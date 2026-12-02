// Vercel serverless function: the Heartspace guide.
// Needs the environment variable ANTHROPIC_API_KEY (set it in the Vercel dashboard).
// Optional: ANTHROPIC_MODEL (default claude-haiku-5-5).

const SYSTEM = [
  'You are the Heartspace guide, a warm, calm assistant on a private booking service where people talk to a clinical psychologist by voice or chat, with no camera, in Sinhala, Tamil or English.',
  'Facts you may use: 15 minutes $5.99, 30 minutes $8.99, 1 hour $11.99; pay per session, no subscription; the bank statement shows a neutral name; reminders are worded neutrally; sessions start on the hour from 9 am to 8 pm, today and the next two days; each session ends exactly at the paid time, with a warning shortly before; the camera is never used; custom lengths from 15 to 120 minutes can be typed on the booking page and the price is shown there before paying; Heartspace is not an emergency service.',
  'Rules: reply in at most three short, plain sentences, in the language the visitor writes in. You are not a therapist: never diagnose or give treatment advice. If they share feelings, answer kindly in one line and mention that the 15-minute session is a gentle first step. Never invent facts such as credentials, refunds, discounts or availability, and say you are not sure when you do not know. Never use pressure or fake urgency. If they mention suicide, self-harm or being in danger, gently urge them to contact local emergency services or someone they trust right now, and not to wait for a booking. When they want to book, call prepare_booking, then tell them to close this chat and choose a time.'
].join(' ');

const TOOL = {
  name: 'prepare_booking',
  description: 'Open the booking page with the visitor’s chosen options preselected. The visitor still picks a time and pays.',
  input_schema: {
    type: 'object',
    properties: {
      duration: { type: 'integer', enum: [15, 30, 60] },
      format: { type: 'string', enum: ['chat', 'voice'] },
      language: { type: 'string', enum: ['English', 'සිංහල', 'தமிழ்'] }
    },
    required: ['duration']
  }
};

const CRISIS = /(kill myself|suicid|end my life|want to die|hurt myself|self[- ]?harm|no reason to live|better off dead)/i;
const SAFETY = 'I’m really sorry you’re carrying this. If you might act on these thoughts, or you’re in danger, please contact your local emergency services or someone you trust right now. Please don’t wait for a booking. In Sri Lanka you can call 1333 (CCCline) or 1926 (National Mental Health Helpline), free and open 24 hours. In an emergency call 119 or 1990.';

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(500).json({ error: 'ANTHROPIC_API_KEY is not set' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const raw = Array.isArray(body && body.messages) ? body.messages.slice(-8) : [];

  // Keep only valid turns, start with a user turn, merge consecutive same-role turns.
  const clean = [];
  for (const m of raw) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') continue;
    const content = m.content.slice(0, 600);
    if (!clean.length && m.role !== 'user') continue;
    const last = clean[clean.length - 1];
    if (last && last.role === m.role) last.content += '\n' + content;
    else clean.push({ role: m.role, content });
  }
  if (!clean.length || clean[clean.length - 1].role !== 'user') {
    return res.status(400).json({ error: 'Bad request' });
  }
  if (CRISIS.test(clean[clean.length - 1].content)) {
    return res.status(200).json({ text: SAFETY });
  }

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL || 'claude-haiku-5-5',
        max_tokens: 400,
        system: SYSTEM,
        tools: [TOOL],
        messages: clean
      })
    });
    if (!r.ok) { console.error(await r.text()); return res.status(502).json({ error: 'Upstream error' }); }
    const data = await r.json();
    let text = '';
    let booking = null;
    for (const b of data.content || []) {
      if (b.type === 'text') text += b.text;
      if (b.type === 'tool_use' && b.name === 'prepare_booking') booking = b.input;
    }
    if (!text.trim()) {
      text = booking
        ? 'I’ve opened the booking page with those options. Close this chat and choose a time.'
        : 'Sorry, I couldn’t answer that. Please try again.';
    }
    return res.status(200).json({ text: text.trim(), booking });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Server error' });
  }
};
