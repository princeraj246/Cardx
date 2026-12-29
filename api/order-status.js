// Payment ho gaya ho to order banata hai (page band/refresh hone par bhi)
const c = require('../lib/core');
module.exports = c.handler(async req => {
  const id = String((req.query && req.query.id) || '');
  if (!/^order_[A-Za-z0-9]+$/.test(id)) throw c.fail('id');
  const orderId = await c.finalize(id);
  return orderId ? { paid: true, id: orderId } : { paid: false };
});
