// Review sirf wahi de sakta hai jise product deliver ho chuka ho
const c = require('../lib/core');
const crypto = require('crypto');
module.exports = c.handler(async req => {
  if (req.method !== 'POST') throw c.fail('POST only', 405);
  const u = await c.user(req), b = req.body || {}, { db, FV } = c.admin();
  const oid = String(b.orderId || ''), pk = String(b.pid || ''), rating = Number(b.rating);
  if (!/^CX[A-Z0-9]{10}$/.test(oid) || !pk || pk.includes('/') || !(rating >= 1 && rating <= 5 && Number.isInteger(rating))) throw c.fail('Review galat hai.');
  const [o, p] = await Promise.all([db.collection('orders').doc(oid).get(), db.collection('products').doc(pk).get()]);
  const od = o.exists && o.data(), name = p.exists && p.data().name;
  const mine = od && (od.uid ? od.uid === u.uid : od.account && od.account.phone === u.phone);
  if (!mine || od.status !== 'Delivered' || !(od.items || []).some(i => i.name === name || i.name.startsWith(name + ' (Size:') || i.name.startsWith(name + ' (Colour:')))
    throw c.fail('Review sirf deliver hue product par de sakte ho.', 403);
  const images = (Array.isArray(b.images) ? b.images : []).slice(0, 3)
    .filter(x => typeof x === 'string' && x.length < 300000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(x));
  const key = pk + '_' + crypto.createHash('sha256').update('cx|' + oid + '|' + pk).digest('hex').slice(0, 24);
  try {
    await db.collection('reviews').doc(key).create({
      pid: pk, pname: String(name).slice(0, 120), rating, title: String(b.title || '').slice(0, 60), text: String(b.text || '').slice(0, 600),
      images, name: u.name.slice(0, 40), verified: true, t: Date.now(), createdAt: FV.serverTimestamp()
    });
  } catch (e) { if (e.code === 6) throw c.fail('Is order ka review pehle de chuke ho.', 409); throw e; }
  return { ok: true };
});
