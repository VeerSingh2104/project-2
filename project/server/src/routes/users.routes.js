import { Router } from 'express';
import { z } from 'zod';
import { User, ROLES } from '../models/User.js';
import { Location } from '../models/Location.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../utils/HttpError.js';
import { parse } from '../utils/validate.js';
import { nonEmptyText, objectId, password } from '../utils/schemas.js';

// User management is manager-only end to end.
const router = Router();
router.use(requireAuth, requireRole(ROLES.MANAGER));

const createBody = z.object({
  email: z.string().trim().toLowerCase().email(),
  name: nonEmptyText(80),
  role: z.enum(Object.values(ROLES)),
  password,
});

const assignmentsBody = z.object({
  locationIds: z.array(objectId).max(200),
});

router.get('/', async (_req, res) => {
  const users = await User.find().sort({ role: 1, name: 1 }).populate('assignedLocations', 'code name');
  res.json({ users: users.map((u) => u.toPublic()) });
});

router.post('/', async (req, res) => {
  const { password, ...fields } = parse(createBody, req.body);
  const user = await User.create({
    ...fields,
    passwordHash: await User.hashPassword(password),
    updatedBy: req.user._id,
  });
  res.status(201).json({ user: user.toPublic() });
});

// Replaces a staff member's full set of assigned locations. Sending the whole
// set (rather than add/remove calls) makes the request idempotent and keeps the
// UI a simple checklist.
router.put('/:id/locations', async (req, res) => {
  const { locationIds } = parse(assignmentsBody, req.body);
  const uniqueIds = [...new Set(locationIds)];

  const user = await User.findById(req.params.id);
  if (!user) throw HttpError.notFound('User not found');
  if (user.role !== ROLES.STAFF) {
    throw HttpError.badRequest('Only staff are assigned to locations; managers can act at every location');
  }

  const found = await Location.countDocuments({ _id: { $in: uniqueIds } });
  if (found !== uniqueIds.length) {
    throw HttpError.badRequest('One or more locations do not exist');
  }

  user.assignedLocations = uniqueIds;
  user.updatedBy = req.user._id;
  await user.save();
  await user.populate('assignedLocations', 'code name');
  res.json({ user: user.toPublic() });
});

export default router;
