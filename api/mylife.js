// My Life Plus activation codes and one-per-customer discount codes.
// Staff (signed in through Heartspace staff sign-in) create a code after a payment is confirmed.
// A visitor enters the code in My Life; the first phone to use it is linked to it until the code's end date.

const crypto = require('crypto');
const { staffFromToken } = require('./staff.js');
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const PLANS = { monthly: 31, yearly: 366 };
const DAY = 864e5;

async function redis(cmds) {
  const r = await fetch(URL_ + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(cmds) });
  if (!r.ok) throw new Error('store ' + r.status);
  return (await r.json()).map(x => x.result);
}
// Only the owner may make or see codes: staff emails listed in MYLIFE_ADMIN_EMAILS (comma-separated, set in Vercel).
// If it is not set, nobody can. Other Heartspace staff keep their Heartspace access but cannot use /mylife/codes.
async function owner(token) {
  const who = await staffFromToken(token);
  if (!who) return { status: 401, error: 'Please sign in as staff.' };
  const allowed = String(process.env.MYLIFE_ADMIN_EMAILS || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean);
  if (allowed.indexOf(String(who).toLowerCase()) < 0) return { status: 403, error: 'Only the owner can make My Life codes.' };
  return { who };
}
function toObj(a) { const o = {}; for (let i = 0; a && i < a.length; i += 2) o[a[i]] = a[i + 1]; return o; }
function newCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I
  const b = crypto.randomBytes(8); let s = '';
  for (let i = 0; i < 8; i++) s += abc[b[i] % abc.length];
  return s.slice(0, 4) + '-' + s.slice(4);
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!URL_ || !TOKEN) return res.status(503).json({ error: 'Activation is not set up yet. Please contact us on WhatsApp.' });
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } } b = b || {};
  try {
    if (b.action === 'makeCode') {
      const o_ = await owner(b.token);
      if (!o_.who) return res.status(o_.status).json({ error: o_.error });
      const who = o_.who;
      const plan = PLANS[b.plan] ? b.plan : null;
      if (!plan) return res.status(400).json({ error: 'Choose monthly or yearly.' });
      const code = newCode();
      await redis([
        ['HSET', 'ml:code:' + code, 'plan', plan, 'days', String(PLANS[plan]), 'ref', String(b.ref || '').slice(0, 40), 'name', String(b.name || '').slice(0, 80), 'by', who, 'created', String(Date.now())],
        ['ZADD', 'ml:codes', String(Date.now()), code]
      ]);
      return res.status(200).json({ code, plan, days: PLANS[plan] });
    }
    if (b.action === 'listCodes') {
      const o_ = await owner(b.token);
      if (!o_.who) return res.status(o_.status).json({ error: o_.error });
      const who = o_.who;
      const codes = (await redis([['ZREVRANGE', 'ml:codes', 0, 49]]))[0] || [];
      if (!codes.length) return res.status(200).json({ codes: [] });
      const rows = await redis(codes.map(c => ['HGETALL', 'ml:code:' + c]));
      return res.status(200).json({ codes: rows.map((r, i) => Object.assign({ code: codes[i] }, toObj(r))).map(x => ({ code: x.code, plan: x.plan, ref: x.ref, name: x.name, created: +x.created || 0, until: +x.until || 0 })) });
    }
    if (b.action === 'makeDiscount') {
      const o_ = await owner(b.token);
      if (!o_.who) return res.status(o_.status).json({ error: o_.error });
      const who = o_.who;
      const pct = Math.round(+b.percent);
      if (!(pct >= 5 && pct <= 90)) return res.status(400).json({ error: 'Choose a discount between 5% and 90%.' });
      const days = Math.min(365, Math.max(1, Math.round(+b.days || 30)));
      const code = newCode();
      await redis([
        ['HSET', 'ml:disc:' + code, 'percent', String(pct), 'expires', String(Date.now() + days * DAY), 'name', String(b.name || '').slice(0, 80), 'by', who, 'created', String(Date.now())],
        ['ZADD', 'ml:discs', String(Date.now()), code]
      ]);
      return res.status(200).json({ code, percent: pct, expires: Date.now() + days * DAY });
    }
    if (b.action === 'listDiscounts') {
      const o_ = await owner(b.token);
      if (!o_.who) return res.status(o_.status).json({ error: o_.error });
      const who = o_.who;
      const codes = (await redis([['ZREVRANGE', 'ml:discs', 0, 49]]))[0] || [];
      if (!codes.length) return res.status(200).json({ codes: [] });
      const rows = await redis(codes.map(c => ['HGETALL', 'ml:disc:' + c]));
      return res.status(200).json({ codes: rows.map((r, i) => { const x = toObj(r); return { code: codes[i], percent: +x.percent, name: x.name, expires: +x.expires || 0, used: +x.used || 0 }; }) });
    }
    if (b.action === 'checkDiscount') {
      const code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const device = String(b.device || '');
      if (code.length !== 8 || !/^[a-z0-9]{16,40}$/.test(device)) return res.status(400).json({ error: 'Please check the code and try again.' });
      const key = 'ml:disc:' + code.slice(0, 4) + '-' + code.slice(4);
      const failKey = 'ml:fail:' + device;
      const [c, fails] = await redis([['HGETALL', key], ['GET', failKey]]);
      if ((+fails || 0) >= 10) return res.status(429).json({ error: 'Too many tries. Please wait an hour or contact us on WhatsApp.' });
      const o = toObj(c);
      if (!o.percent) { await redis([['INCR', failKey], ['EXPIRE', failKey, 3600]]); return res.status(404).json({ error: 'That discount code was not found.' }); }
      if (+o.expires < Date.now()) return res.status(410).json({ error: 'This discount code has expired.' });
      if (o.device && o.device !== device) return res.status(409).json({ error: 'This discount code has already been used.' });
      if (!o.device) await redis([['HSET', key, 'device', device, 'used', String(Date.now())]]);
      return res.status(200).json({ ok: true, code: code.slice(0, 4) + '-' + code.slice(4), percent: +o.percent });
    }
    if (b.action === 'activate') {
      const code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const device = String(b.device || '');
      if (code.length !== 8 || !/^[a-z0-9]{16,40}$/.test(device)) return res.status(400).json({ error: 'Please check the code and try again.' });
      const key = 'ml:code:' + code.slice(0, 4) + '-' + code.slice(4);
      const failKey = 'ml:fail:' + device;
      const [c, fails] = await redis([['HGETALL', key], ['GET', failKey]]);
      if ((+fails || 0) >= 10) return res.status(429).json({ error: 'Too many tries. Please wait an hour or contact us on WhatsApp.' });
      const o = toObj(c);
      if (!o.plan) { await redis([['INCR', failKey], ['EXPIRE', failKey, 3600]]); return res.status(404).json({ error: 'That code was not found. Please check it and try again.' }); }
      if (o.device && o.device !== device) return res.status(409).json({ error: 'This code is already in use on another phone. Contact us on WhatsApp if you changed phones.' });
      let until = +o.until || 0;
      if (!o.device) { until = Date.now() + (+o.days) * DAY; await redis([['HSET', key, 'device', device, 'until', String(until), 'activated', String(Date.now())]]); }
      if (until < Date.now()) return res.status(410).json({ error: 'This code has ended. Renew My Life Plus in the Services tab.' });
      return res.status(200).json({ ok: true, plan: o.plan, until });
    }
    return res.status(400).json({ error: 'Unknown action' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Activation is not available right now. Please try again.' });
  }
};
