const { ApiError } = require('../errors');

module.exports = function rateLimit({ windowMs, max }) {
  const hits = new Map(); // ip -> { count, resetAt }

  setInterval(() => {
    const now = Date.now();
    for (const [key, e] of hits) if (e.resetAt <= now) hits.delete(key);
  }, windowMs).unref();

  return (req, res, next) => {
    const key = req.ip;
    const now = Date.now();
    let e = hits.get(key);
    if (!e || e.resetAt <= now) {
      e = { count: 0, resetAt: now + windowMs };
      hits.set(key, e);
    }
    e.count++;

    res.set({
      'X-RateLimit-Limit': String(max),
      'X-RateLimit-Remaining': String(Math.max(0, max - e.count)),
      'X-RateLimit-Reset': String(Math.ceil(e.resetAt / 1000)),
    });

    if (e.count > max) {
      const retryAfter = Math.ceil((e.resetAt - now) / 1000);
      res.set('Retry-After', String(retryAfter));
      return next(new ApiError(429, 'TOO_MANY_REQUESTS',
        `Слишком много запросов. Повторите через ${retryAfter} с.`));
    }
    next();
  };
};