// Server ka common code. Keys sirf Vercel Environment Variables se aati hain.
const crypto = require('crypto');
let cached;
function admin() {
  if (cached) return cached;
  const a = require('firebase-admin');
  if (!a.apps.length) a.initializeApp({ credential: a.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  return (cached = { db: a.firestore(), auth: a.auth(), FV: a.firestore.FieldValue });
}
const fail = (msg, code = 400, extra) => Object.assign(new Error(msg), { code, extra, show: true });

async function user(req) {
  const t = String(req.headers.authorization || '').replace(/^Bearer /, '');
  let d;
  try { d = await admin().auth.verifyIdToken(t); } catch (e) { throw fail('Dobara login karo.', 401); }
  const m = /^(\d{10})@phone\.cardx\.app$/.exec(d.email || '');
  if (!m) throw fail('Customer account se login karo.', 401);
  return { uid: d.uid, phone: m[1], name: String(d.name || 'Customer').slice(0, 60) };
}

async function razorpay(path, body) {
  const id = (process.env.RAZORPAY_KEY_ID || '').trim(), secret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!id || !secret) throw fail('Payment setup adhoora hai.', 500);
  const r = await fetch('https://api.razorpay.com/v1/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64') },
    body: body ? JSON.stringify(body) : undefined
  });
  const j = await r.json();
  if (!r.ok) throw fail((j.error && j.error.description) || 'Razorpay error', 502);
  return j;
}

// Website (index.html) wale hisaab jaisa hi
function refCode(ph) {
  let h = 0; const s = 'cardx-ref-' + ph;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0;
  return 'CX' + h.toString(36).toUpperCase().padStart(5, '0').slice(-5);
}
function offerFrom(o) {
  o = o || { on: false, pct: 0 };
  return {
    on: o.on !== false, pct: Math.max(0, Math.min(90, Number(o.pct) || 0)), end: Number(o.end) || 0,
    codFree: o.codFree !== false, fOn: o.fOn !== false, fCode: String(o.fCode || 'FIRST10').toUpperCase(),
    fPct: o.fPct == null ? 10 : Math.max(0, Math.min(90, Number(o.fPct) || 0)),
    fMax: o.fMax == null ? 100 : Math.max(0, Number(o.fMax) || 0)
  };
}
function salePrice(p, listed, offer, now) {
  const x = Number(p.offPct) || 0;
  if (x > 0 && (!Number(p.offEnd) || Number(p.offEnd) > now)) return Math.round(listed * (1 - Math.min(90, x) / 100));
  return offer.on && offer.pct > 0 && (!offer.end || offer.end > now) ? Math.round(listed * (1 - offer.pct / 100)) : listed;
}

async function priceCart(db, items, offer) {
  if (!Array.isArray(items) || !items.length || items.length > 50) throw fail('Bag khali ya galat hai.');
  const out = [];
  let prepaid = false;
  for (const it of items) {
    const full = String((it && it.name) || '').slice(0, 300), qty = Math.floor(Number(it && it.qty));
    if (!full || !(qty >= 1 && qty <= 999)) throw fail('Bag me quantity galat hai.');
    let base = full.replace(/ \(Colour: [^()]*(\([^()]*\))?[^()]*\)$/, ''), size = null;
    const m = /^(.*?) \(Size: (.*)\)$/.exec(base);
    if (m) { base = m[1]; size = m[2]; }
    const snap = await db.collection('products').where('name', '==', base).limit(1).get();
    if (snap.empty) throw fail('"' + base + '" ab available nahi hai. Bag se hata kar dobara add karo.');
    const p = snap.docs[0].data();
    if (p.oos) throw fail('"' + base + '" abhi stock me nahi hai. Bag se hata do.');
    let listed = Number(p.price);
    if (Array.isArray(p.sizes) && p.sizes.length) {
      const s = p.sizes.find(s => s.l === size);
      if (!s) throw fail('"' + base + '" ka size dobara chuno.');
      listed = Number(s.p) || Number(p.price);
    }
    const price = salePrice(p, listed, offer, Date.now());
    if (!(price > 0)) throw fail('"' + base + '" ki price set nahi hai.');
    prepaid = prepaid || !!p.prepaid;
    out.push({ name: full, price, qty });
  }
  return { items: out, prepaid, sub: out.reduce((a, i) => a + i.price * i.qty, 0) };
}

// coupon aur refer discount me se jo bada ho
async function discount(db, u, sub, code, offer) {
  let best = null;
  code = String(code || '').toUpperCase();
  if (code && !code.startsWith('REFER')) {
    if (!offer.fOn || !offer.fPct || code !== offer.fCode) throw fail('Coupon chalu nahi hai. Hata kar order karo.');
    const q = await db.collection('orders').where('account.phone', '==', u.phone).limit(10).get();
    if (q.docs.some(d => d.data().status !== 'Cancelled')) throw fail('Ye coupon sirf pehle order par chalta hai.');
    const amt = Math.min(Math.round(sub * offer.fPct / 100), offer.fMax > 0 ? offer.fMax : Infinity);
    if (amt > 0) best = { code, amt };
  }
  const r = await db.collection('refRewards').doc(refCode(u.phone)).get();
  const x = r.exists ? r.data() : {};
  const free = (x.earned || []).map((id, i) => ({ id, pct: i ? 15 : 10 })).filter(e => !(x.used || []).includes(e.id));
  if (free.length) {
    const b = free.reduce((a, c) => (c.pct > a.pct ? c : a)), amt = Math.round(sub * b.pct / 100);
    if (amt > 0 && (!best || amt > best.amt)) best = { code: 'REFER' + b.pct, amt, rw: b.id };
  }
  return best;
}

function orderId() {
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return 'CX' + Array.from(crypto.randomBytes(10), x => A[x % A.length]).join('');
}

// Ek hi order do baar nahi banta: create() pehle se bane order par fail hota hai
async function saveOrder(order) {
  const { db, FV } = admin();
  const now = Date.now();
  const ref = db.collection('orders').doc(order.id);
  // paisa poora aa gaya (captured) to seedha Confirmed, warna Pending
  const history = [{ s: 'Pending', t: now }];
  if (order.captured) history.push({ s: 'Confirmed', t: now });
  try {
    await ref.create(Object.assign({}, order, {
      status: order.captured ? 'Confirmed' : 'Pending', history, createdAt: FV.serverTimestamp()
    }));
  } catch (e) {
    if (e.code !== 6) throw e;
    // order pehle "authorized" par bana tha aur ab paisa capture hua: tabhi Confirmed karo
    if (order.captured) await db.runTransaction(async t => {
      const d = (await t.get(ref)).data();
      if (d && d.status === 'Pending' && d.captured === false)
        t.update(ref, { status: 'Confirmed', captured: true, note: order.note, history: FV.arrayUnion({ s: 'Confirmed', t: now }) });
    });
    return order.id;
  }
  if (order.coupon && order.coupon.rw)
    await db.collection('refRewards').doc(refCode(order.account.phone)).set({ used: FV.arrayUnion(order.coupon.rw) }, { merge: true });
  return order.id;
}

// Razorpay se paisa pakka aane par hi order banta hai
async function finalize(rzpId) {
  const { db } = admin();
  const s = await db.collection('pendingPay').doc(rzpId).get();
  if (!s.exists) return null;
  const pend = s.data().order;
  const list = (await razorpay('orders/' + rzpId + '/payments')).items || [];
  const p = list.find(x => x.status === 'captured') || list.find(x => x.status === 'authorized');
  if (!p || p.amount !== Math.round(pend.total * 100)) return null;
  const note = p.status === 'captured' ? 'Razorpay payment mil gaya' : 'Razorpay payment authorized hai — capture check karein';
  return saveOrder(Object.assign({}, pend, { paid: true, captured: p.status === 'captured', paymentId: p.id, note }));
}

const handler = fn => async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!process.env.FIREBASE_SERVICE_ACCOUNT) throw fail('Server setup adhoora hai (FIREBASE_SERVICE_ACCOUNT).', 500);
    res.status(200).json(await fn(req));
  } catch (e) {
    if (!e.show) console.error(e);
    res.status(e.show ? e.code : 500).json(Object.assign({ error: e.show ? e.message : 'Server error' }, e.extra));
  }
};
module.exports = { admin, user, razorpay, refCode, offerFrom, priceCart, discount, orderId, saveOrder, finalize, handler, fail };
