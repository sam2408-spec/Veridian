// Quiet Room live session room: text chat and the signalling for an audio-only call.
// Storage: Upstash Redis (add it from the Vercel Marketplace and connect it to this project).
// Needs: KV_REST_API_URL + KV_REST_API_TOKEN (or UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN), and QR_HOST_PIN.
// Optional TURN relay for calls on strict mobile networks: QR_TURN_URL, QR_TURN_USER, QR_TURN_PASS.
// Nothing is kept after a session: every key expires shortly after the session ends.

const crypto = require('crypto');

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const KEEP_AFTER_END = 30 * 60;        // seconds the room stays readable after it ends
const MAX_LIFETIME = 3 * 24 * 3600;    // an unused room disappears after three days

async function redis(cmds) {
  const r = await fetch(URL_ + '/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds)
  });
  if (!r.ok) throw new Error('store ' + r.status);
  const out = await r.json();
  return out.map(x => x.result);
}
function tok(n) { return crypto.randomBytes(n).toString('base64url'); }
function same(a, b) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function iceServers() {
  const list = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  if (process.env.QR_TURN_URL) {
    list.push({ urls: process.env.QR_TURN_URL.split(',').map(s => s.trim()), username: process.env.QR_TURN_USER || '', credential: process.env.QR_TURN_PASS || '' });
  }
  return list;
}
function toObj(arr) { const o = {}; for (let i = 0; arr && i < arr.length; i += 2) o[arr[i]] = arr[i + 1]; return o; }

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    // Health check: is the store connected and the PIN set? Reveals nothing else.
    let store = false;
    try { if (URL_ && TOKEN) store = (await redis([['PING']]))[0] === 'PONG'; } catch (e) { store = false; }
    return res.status(200).json({ store, pin: !!process.env.QR_HOST_PIN });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!URL_ || !TOKEN) return res.status(503).json({ error: 'The session room is not set up yet.' });
  let b = req.body;
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  b = b || {};
  const code = String(b.code || '').toUpperCase();
  if (!/^QR-[A-Z0-9]{4,10}$/.test(code)) return res.status(400).json({ error: 'Invalid booking code' });
  const K = 'qr:' + code, M = K + ':msg', S = K + ':sig:';
  const now = Date.now();

  try {
    // The psychologist opens a room for a paid booking.
    if (b.action === 'create') {
      const pin = process.env.QR_HOST_PIN;
      const staff = await require('./staff.js').staffFromToken(b.staffToken);
      if (!staff && !(pin && same(b.pin, pin))) return res.status(401).json({ error: 'Please sign in to the staff area again.' });
      const minutes = Math.max(5, Math.min(180, parseInt(b.minutes, 10) || 30));
      const fmt = b.fmt === 'voice' ? 'voice' : 'chat';
      const existing = toObj((await redis([['HGETALL', K]]))[0]);
      if (existing.hostKey && !b.replace) {
        return res.status(200).json({ code, clientKey: existing.clientKey, hostKey: existing.hostKey, minutes: +existing.minutes, fmt: existing.fmt, reused: true });
      }
      const room = { clientKey: tok(18), hostKey: tok(18), minutes: String(minutes), fmt, status: 'waiting', created: String(now) };
      await redis([['DEL', K, M, S + 'host', S + 'client'], ['HSET', K, ...Object.entries(room).flat()], ['EXPIRE', K, MAX_LIFETIME]]);
      return res.status(200).json({ code, clientKey: room.clientKey, hostKey: room.hostKey, minutes, fmt });
    }

    const room = toObj((await redis([['HGETALL', K]]))[0]);
    if (!room.hostKey) return res.status(404).json({ error: 'This room does not exist or has closed.' });
    const role = same(b.key, room.hostKey) ? 'host' : same(b.key, room.clientKey) ? 'client' : null;
    if (!role) return res.status(403).json({ error: 'This link is not valid.' });
    const other = role === 'host' ? 'client' : 'host';
    let endAt = +room.endAt || 0;
    let status = room.status;
    if (status === 'live' && endAt && now >= endAt) {
      status = 'ended';
      await redis([['HSET', K, 'status', 'ended'], ['EXPIRE', K, KEEP_AFTER_END], ['EXPIRE', M, KEEP_AFTER_END], ['DEL', S + 'host', S + 'client']]);
    }
    const seen = 'seen_' + role;

    if (b.action === 'start') {
      if (role !== 'host') return res.status(403).json({ error: 'Only the psychologist can start the session.' });
      if (status !== 'waiting') return res.status(409).json({ error: 'The session has already started.' });
      endAt = now + (+room.minutes) * 60000;
      await redis([['HSET', K, 'status', 'live', 'startAt', String(now), 'endAt', String(endAt)],
        ['RPUSH', M, JSON.stringify({ f: 'sys', t: 'start', at: now })], ['EXPIRE', K, Math.ceil((endAt - now) / 1000) + KEEP_AFTER_END], ['EXPIRE', M, Math.ceil((endAt - now) / 1000) + KEEP_AFTER_END]]);
      return res.status(200).json({ ok: true, endAt });
    }

    if (b.action === 'send') {
      if (status !== 'live') return res.status(409).json({ error: status === 'ended' ? 'The session has ended.' : 'The session has not started yet.' });
      const t = String(b.text || '').slice(0, 2000).trim();
      if (!t) return res.status(400).json({ error: 'Empty message' });
      await redis([['RPUSH', M, JSON.stringify({ f: role, t, at: now })]]);
      return res.status(200).json({ ok: true });
    }

    if (b.action === 'signal') {
      if (status !== 'live') return res.status(409).json({ error: 'The session is not live.' });
      const data = JSON.stringify(b.data || null).slice(0, 20000);
      await redis([['RPUSH', S + other, data], ['EXPIRE', S + other, 3600]]);
      return res.status(200).json({ ok: true });
    }

    if (b.action === 'end') {
      if (status === 'ended') return res.status(200).json({ ok: true });
      await redis([['HSET', K, 'status', 'ended', 'endAt', String(now), 'endedBy', role],
        ['RPUSH', M, JSON.stringify({ f: 'sys', t: 'ended', by: role, at: now })],
        ['EXPIRE', K, KEEP_AFTER_END], ['EXPIRE', M, KEEP_AFTER_END], ['DEL', S + 'host', S + 'client']]);
      return res.status(200).json({ ok: true });
    }

    if (b.action === 'poll') {
      const since = Math.max(0, parseInt(b.since, 10) || 0);
      const r = await redis([['LRANGE', M, since, since + 199], ['LRANGE', S + role, 0, -1], ['DEL', S + role], ['HSET', K, seen, String(now)]]);
      const otherSeen = +room['seen_' + other] || 0;
      return res.status(200).json({
        role, status, minutes: +room.minutes, fmt: room.fmt, endAt, now,
        msgs: (r[0] || []).map(x => { try { return JSON.parse(x); } catch (e) { return null; } }).filter(Boolean),
        signals: (r[1] || []).map(x => { try { return JSON.parse(x); } catch (e) { return null; } }).filter(Boolean),
        otherHere: now - otherSeen < 8000,
        ice: iceServers()
      });
    }

    return res.status(400).json({ error: 'Unknown action' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'The room is not available right now. Please try again.' });
  }
};
