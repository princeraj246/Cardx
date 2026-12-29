// Razorpay khud batata hai ki payment aa gayi: customer page band kar de tab bhi order banta hai
import crypto from 'node:crypto';
import core from '../lib/core.js';

const EVENTS = ['payment.authorized', 'payment.captured', 'order.paid'];
const reply = (status, data) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(request) {
  const secret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  if (!secret) return reply(500, { error: 'RAZORPAY_WEBHOOK_SECRET set nahi hai' });

  // Signature asli (raw) body par banta hai, isliye pehle text padho
  const raw = await request.text();
  const got = Buffer.from(request.headers.get('x-razorpay-signature') || '');
  const want = Buffer.from(crypto.createHmac('sha256', secret).update(raw).digest('hex'));
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return reply(401, { error: 'signature galat' });

  try {
    const body = JSON.parse(raw);
    if (!EVENTS.includes(body.event)) return reply(200, { ignored: true });
    const rzpId = body.payload?.payment?.entity?.order_id || body.payload?.order?.entity?.id || '';
    if (!/^order_[A-Za-z0-9]+$/.test(rzpId)) return reply(200, { ignored: true });
    // finalize Razorpay se payment dobara confirm karta hai, aur ek order do baar nahi banta
    const orderId = await core.finalize(rzpId);
    return reply(200, { ok: true, id: orderId || null });
  } catch (e) {
    console.error(e);
    return reply(500, { error: 'Server error' }); // Razorpay dobara bhejega
  }
}
