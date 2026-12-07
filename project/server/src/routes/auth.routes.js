import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { HttpError } from '../utils/HttpError.js';
import { parse } from '../utils/validate.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1, 'Password is required'),
});

router.post('/login', async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);

  const user = await User.findOne({ email }).select('+passwordHash');
  // Same message whether the email or the password is wrong, so the
  // endpoint can't be used to discover which emails have accounts.
  const ok = user && user.active && (await user.checkPassword(password));
  if (!ok) {
    throw HttpError.unauthorized('Incorrect email or password');
  }

  res.json({ token: signToken(user), user: user.toPublic() });
});

router.get('/me', requireAuth, async (req, res) => {
  await req.user.populate('assignedLocations', 'code name');
  res.json({ user: req.user.toPublic() });
});

export default router;
