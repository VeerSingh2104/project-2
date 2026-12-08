import { Router } from 'express';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { users } from '../db/schema.js';
import { checkPassword, createUser, findUserByEmail, hashPassword, ROLES, userToPublic } from '../db/users.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { loginLimiter, signupLimiter } from '../middleware/rateLimits.js';
import { HttpError } from '../utils/HttpError.js';
import { parse } from '../utils/validate.js';
import { nonEmptyText, password } from '../utils/schemas.js';

const router = Router();

const email = z.string().trim().toLowerCase().email('Enter a valid email address');

const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
});

// No role field: .strict() rejects one outright, so nobody can sign
// themselves up as a manager.
const signupSchema = z.object({ name: nonEmptyText(80), email, password }).strict();

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: password,
  })
  .strict()
  .refine((b) => b.currentPassword !== b.newPassword, {
    message: 'New password must be different from the current one',
    path: ['newPassword'],
  });

router.post('/login', loginLimiter, async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);

  const user = await findUserByEmail(email);
  // Same message whether the email or the password is wrong, so the
  // endpoint can't be used to discover which emails have accounts.
  const ok = user && user.active && (await checkPassword(user, password));
  if (!ok) {
    throw HttpError.unauthorized('Incorrect email or password');
  }

  res.json({ token: signToken(user), user: userToPublic(user) });
});

// Public self sign-up. Always creates staff with no assigned locations: they
// can browse stock but cannot record movements until a manager assigns them.
router.post('/signup', signupLimiter, async (req, res) => {
  const { password, ...fields } = parse(signupSchema, req.body);
  // A duplicate email surfaces as a 409 from the unique index (error handler).
  const user = await createUser({ ...fields, role: ROLES.STAFF, password });
  res.status(201).json({ token: signToken(user), user: userToPublic(user) });
});

router.get('/me', requireAuth, async (req, res) => {
  res.json({ user: userToPublic(req.user) });
});

// Changing the password ends every other session (requireAuth rejects tokens
// issued before passwordChangedAt); this one continues with the fresh token
// returned here.
router.post('/change-password', requireAuth, loginLimiter, async (req, res) => {
  const { currentPassword, newPassword } = parse(changePasswordSchema, req.body);
  if (!(await checkPassword(req.user, currentPassword))) {
    throw HttpError.badRequest('Current password is incorrect', [
      { field: 'currentPassword', message: 'Current password is incorrect' },
    ]);
  }
  const now = new Date();
  await db
    .update(users)
    .set({ passwordHash: await hashPassword(newPassword), passwordChangedAt: now, updatedAt: now })
    .where(eq(users.id, req.user.id));
  res.json({ token: signToken(req.user) });
});

export default router;
