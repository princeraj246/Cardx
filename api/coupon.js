if (!code || code.includes("/"))
  return res.json({ ok: false, msg: "Coupon galat hai" });
