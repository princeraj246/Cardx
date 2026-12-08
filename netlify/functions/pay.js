// CardX Razorpay server function. Keys Netlify ke Environment variables se aati hain.
const crypto = require('crypto');

const reply = (code, body) => ({ statusCode: code, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

exports.handler = async (event) => {
  const id = process.env.RAZORPAY_KEY_ID, secret = process.env.RAZORPAY_KEY_SECRET;
  if (event.httpMethod !== 'POST') return reply(405, { error: 'POST only' });
  if (!id || !secret) return reply(500, { error: 'Razorpay keys set nahi hain' });
  let b;
  try { b = JSON.parse(event.body || '{}'); } catch (e) { return reply(400, { error: 'Bad request' }); }

  if (b.action === 'create') {
    const amount = Math.round(Number(b.amount) * 100);
    if (!(amount >= 100)) return reply(400, { error: 'Amount galat hai' });
    const r = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64') },
      body: JSON.stringify({ amount, currency: 'INR', receipt: String(b.receipt || '').slice(0, 40), payment_capture: 1 })
    });
    const d = await r.json();
    if (!r.ok) return reply(502, { error: (d.error && d.error.description) || 'Razorpay error' });
    return reply(200, { key: id, orderId: d.id, amount: d.amount });
  }

  if (b.action === 'verify') {
    const good = crypto.createHmac('sha256', secret).update(b.razorpay_order_id + '|' + b.razorpay_payment_id).digest('hex');
    const got = String(b.razorpay_signature || '');
    const ok = got.length === good.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(good));
    return reply(ok ? 200 : 400, { ok });
  }

  return reply(400, { error: 'Unknown action' });
};
