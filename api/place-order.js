const c = require('../lib/core');
const text = (v, n) => String(v || '').trim().slice(0, n);
module.exports = c.handler(async req => {
  if (req.method !== 'POST') throw c.fail('POST only', 405);
  const u = await c.user(req), b = req.body || {}, { db } = c.admin();
  const method = b.method;
  if (method !== 'cod' && method !== 'razorpay') throw c.fail('Payment method galat hai.');
  const a = b.address || {};
  const address = { name: text(a.name, 60), phone: text(a.phone, 10), pin: text(a.pin, 6), addr: text(a.addr, 400) };
  if (!address.name || !/^\d{10}$/.test(address.phone) || !/^\d{6}$/.test(address.pin) || address.addr.length < 10)
    throw c.fail('Delivery address poora bharo.');
  const o = await db.collection('settings').doc('offer').get();
  const offer = c.offerFrom(o.exists ? o.data() : null);
  const cart = await c.priceCart(db, b.items, offer);
  if (method === 'cod' && cart.prepaid) throw c.fail('Is bag par COD nahi hai. Online Payment chuno.');
  const cpn = await c.discount(db, u, cart.sub, b.coupon, offer);
  const total = Math.max(0, cart.sub - (cpn ? cpn.amt : 0)) + (method === 'cod' && !offer.codFree ? 70 : 0);
  if (Number(b.total) !== total) throw c.fail('Price badal gayi hai. Naya total ₹' + total + '. Bag khali karke dobara add karo.', 409, { total });
  const order = { id: c.orderId(), uid: u.uid, items: cart.items, total, method, address, account: { name: u.name, phone: u.phone } };
  if (cpn) order.coupon = cpn;
  const ref = text(b.refBy, 7);
  if (/^CX[A-Z0-9]{5}$/.test(ref) && ref !== c.refCode(u.phone) && ref !== c.refCode(address.phone)) order.refBy = ref;
  const l = b.location;
  if (l && isFinite(l.lat) && isFinite(l.lng)) order.location = { lat: Number(l.lat), lng: Number(l.lng), acc: Number(l.acc) || 0 };
  order.notify = !!b.notify;
  if (method === 'cod') { await c.saveOrder(order); return { done: true, id: order.id, total }; }
  if (total < 1) throw c.fail('Total ₹0 hai, COD chuno.');
  const rz = await c.razorpay('orders', { amount: Math.round(total * 100), currency: 'INR' });
  await db.collection('pendingPay').doc(rz.id).set({ uid: u.uid, order, t: Date.now() });
  return { done: false, rzpOrderId: rz.id, keyId: process.env.RAZORPAY_KEY_ID.trim(), amount: rz.amount, id: order.id, total };
});
