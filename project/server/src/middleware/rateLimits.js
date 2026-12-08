import { rateLimit } from 'express-rate-limit';

// Per-IP limits on the unauthenticated auth endpoints. In-memory store: fine
// for one server process; several instances would need a shared store (Redis).
const json429 = (message) => (_req, res) => res.status(429).json({ error: message });

// Password guessing: only failed attempts count, so a user who signs in
// successfully is never locked out by their own logins.
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: json429('Too many failed sign-in attempts. Please wait 15 minutes and try again.'),
});

// Mass account creation.
export const signupLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: json429('Too many accounts created from this network. Please try again later.'),
});
