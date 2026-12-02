// Quiet Room staff accounts: sign in with email and password.
// New staff accounts need the setup PIN (QR_HOST_PIN), so only Veridian can add staff.
// Passwords are stored only as scrypt hashes. Sign-ins last 12 hours.

const crypto = require('crypto');
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const SESSION_TTL = 12 * 3600;

async function redis(cmds) {
  const r = await fetch(URL_ + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(cmds) });
  if (!r.ok) throw new Error('store ' + r.status);
  return (await r.json()).map(x => x.result);
}
function same(a, b) { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && crypto.timingSafeEqual(x, y); }
function hash(pw, salt) { return new Promise((ok, no) => crypto.scrypt(pw, salt, 64, (e, k) => e ? no(e) : ok(k.toString('hex')))); }
function toObj(a) { const o = {}; for (let i = 0; a && i < a.length; i += 2) o[a[i]] = a[i + 1]; return o; }

// Shared with api/room.js: returns the staff email for a valid sign-in token, or null.
async function staffFromToken(t) {
  if (!t || typeof t !== 'string' || t.length > 100) return null;
  const r = await redis([['GET', 'qr:sess:' + t]]);
  return r[0] || null;
}

async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!URL_ || !TOKEN) return res.status(503).json({ error: 'Staff sign-in is not set up yet.' });
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } } b = b || {};
  const email = String(b.email || '').trim().toLowerCase();
  try {
    if (b.action === 'register') {
      const pin = process.env.QR_HOST_PIN;
      if (!pin || !same(b.setupPin, pin)) return res.status(403).json({ error: 'The setup PIN is not correct.' });
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
      const pw = String(b.password || '');
      if (pw.length < 8) return res.status(400).json({ error: 'Use a password of at least 8 characters.' });
      const salt = crypto.randomBytes(16).toString('hex');
      await redis([['HSET', 'qr:staff:' + email, 'salt', salt, 'hash', await hash(pw, salt), 'name', String(b.name || '').slice(0, 80), 'created', String(Date.now())]]);
      return res.status(200).json({ ok: true });
    }
    if (b.action === 'login') {
      const failKey = 'qr:fail:' + email;
      const [acct, fails] = await redis([['HGETALL', 'qr:staff:' + email], ['GET', failKey]]);
      if ((+fails || 0) >= 8) return res.status(429).json({ error: 'Too many attempts. Please wait 15 minutes and try again.' });
      const a = toObj(acct);
      const ok = a.hash && same(await hash(String(b.password || ''), a.salt), a.hash);
      if (!ok) { await redis([['INCR', failKey], ['EXPIRE', failKey, 900]]); return res.status(403).json({ error: 'Email or password is not correct.' }); }
      const t = crypto.randomBytes(24).toString('base64url');
      await redis([['SET', 'qr:sess:' + t, email, 'EX', SESSION_TTL], ['DEL', failKey]]);
      return res.status(200).json({ token: t, email, name: a.name || '' });
    }
    if (b.action === 'me') {
      const who = await staffFromToken(b.token);
      if (!who) return res.status(401).json({ error: 'Please sign in.' });
      return res.status(200).json({ email: who });
    }
    if (b.action === 'bookings' || b.action === 'setStatus') {
      const who = await staffFromToken(b.token);
      if (!who) return res.status(401).json({ error: 'Please sign in.' });
      if (b.action === 'setStatus') {
        const ref = String(b.ref || '').toUpperCase(), st = String(b.status || '');
        if (!/^QR-\d{6}$/.test(ref) || ['awaiting payment', 'paid', 'room sent', 'completed', 'cancelled'].indexOf(st) < 0) return res.status(400).json({ error: 'Invalid request' });
        await redis([['HSET', 'qr:bk:' + ref, 'status', st, 'updatedBy', who, 'updated', String(Date.now())]]);
        return res.status(200).json({ ok: true });
      }
      const refs = (await redis([['ZREVRANGE', 'qr:bookings', 0, 99]]))[0] || [];
      if (!refs.length) return res.status(200).json({ bookings: [] });
      const rows = await redis(refs.map(r => ['HGETALL', 'qr:bk:' + r]));
      const list = rows.map(toObj).filter(x => x.ref);
      const gone = refs.filter((r, i) => !toObj(rows[i]).ref);
      if (gone.length) await redis([['ZREM', 'qr:bookings', ...gone]]);
      return res.status(200).json({ bookings: list });
    }
    if (b.action === 'logout') {
      if (b.token) await redis([['DEL', 'qr:sess:' + String(b.token).slice(0, 100)]]);
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ error: 'Unknown action' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Sign-in is not available right now. Please try again.' });
  }
}
module.exports = handler;
module.exports.staffFromToken = staffFromToken;
