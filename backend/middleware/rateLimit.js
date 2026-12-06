// Small in-memory fixed-window limiter (no extra dependency).
// Per-process only: run a shared store (e.g. Redis) if the API is scaled to several instances.
export function createRateLimiter({ windowMs, max, keyFn, message }) {
  const hits = new Map();

  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) if (entry.resetAt <= now) hits.delete(key);
  }, windowMs);
  timer.unref();

  return function rateLimit(request, response, next) {
    const key = keyFn(request);
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      response.set("Retry-After", String(Math.ceil((entry.resetAt - now) / 1000)));
      return response.status(429).json({ error: message });
    }
    return next();
  };
}

// 10 login attempts per 15 minutes per IP + email combination.
export const loginRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyFn: (request) => {
    const email = typeof request.body?.email === "string" ? request.body.email.trim().toLowerCase() : "";
    return `${request.ip}|${email}`;
  },
  message: "Too many sign-in attempts. Try again in a few minutes.",
});
