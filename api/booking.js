// Quiet Room bookings: the booking page saves each booking here so the care team can see it.
// Only signed-in staff can read bookings (see api/staff.js). Bookings are kept for 120 days.
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const KEEP = 120 * 24 * 3600;

async function redis(cmds) {
  const r = await fetch(URL_ + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(cmds) });
  if (!r.ok) throw new Error('store ' + r.status);
  return (await r.json()).map(x => x.result);
}
const clip = (v, n) => String(v == null ? '' : v).slice(0, n);

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!URL_ || !TOKEN) return res.status(503).json({ error: 'Bookings are not available right now.' });
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } } b = b || {};
  const ref = String(b.ref || '').toUpperCase();
  if (!/^QR-\d{6}$/.test(ref)) return res.status(400).json({ error: 'Invalid booking code' });
  try {
    // Simple limit: at most 20 bookings an hour from one connection.
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
    const lim = 'qr:rl:bk:' + ip;
    const [n] = await redis([['INCR', lim], ['EXPIRE', lim, 3600]]);
    if (n > 20) return res.status(429).json({ error: 'Too many bookings. Please try again later.' });
    const K = 'qr:bk:' + ref;
    const exists = (await redis([['EXISTS', K]]))[0];
    if (exists) return res.status(200).json({ ok: true, ref });
    const rec = {
      ref, created: String(Date.now()), status: 'awaiting payment',
      when: clip(b.when, 80), whenIso: clip(b.whenIso, 40), length: clip(b.length, 40), minutes: String(Math.max(5, Math.min(180, parseInt(b.minutes, 10) || 30))),
      format: clip(b.format, 20), lang: clip(b.lang, 20), type: clip(b.type, 30), total: clip(b.total, 30),
      nick: clip(b.nick, 60), emergency: clip(b.emergency, 120)
    };
    await redis([['HSET', K, ...Object.entries(rec).flat()], ['EXPIRE', K, KEEP], ['ZADD', 'qr:bookings', Date.now(), ref]]);
    return res.status(200).json({ ok: true, ref });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Could not save the booking.' });
  }
};
