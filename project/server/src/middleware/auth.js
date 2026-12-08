import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { findUserById } from '../db/users.js';
import { HttpError } from '../utils/HttpError.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function signToken(user) {
  return jwt.sign({ sub: user.id }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

// Verifies the Bearer token and loads the user fresh from the database.
// The token only carries the user id, not the role: reloading means a role
// change or deactivation takes effect on the very next request rather than
// when the token happens to expire.
export async function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw HttpError.unauthorized();
  }
  req.user = await userFromToken(token);
  next();
}

// Shared by HTTP requests and the realtime socket handshake, so both apply
// the same session rules. Throws a 401 HttpError when the token is not usable.
export async function userFromToken(token) {
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    throw HttpError.unauthorized('Session expired or invalid, please sign in again');
  }

  // A token for a user id that is not a uuid can't match anyone.
  const user = UUID.test(String(payload.sub)) ? await findUserById(payload.sub) : null;
  if (!user || !user.active) {
    throw HttpError.unauthorized('Account not found or disabled');
  }
  // iat is in whole seconds, so compare at that resolution: the fresh token
  // handed back by change-password (same second) stays valid.
  if (user.passwordChangedAt && payload.iat < Math.floor(user.passwordChangedAt.getTime() / 1000)) {
    throw HttpError.unauthorized('Your password was changed, please sign in again');
  }
  return user;
}

// Usage: router.post('/items', requireAuth, requireRole('manager'), handler)
export function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      throw HttpError.forbidden();
    }
    next();
  };
}
