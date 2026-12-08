import { Router } from 'express';
import { z } from 'zod';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { locations, userLocations, users } from '../db/schema.js';
import { createUser, findUserById, listUsers, ROLES, userToPublic } from '../db/users.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../utils/HttpError.js';
import { parse } from '../utils/validate.js';
import { id, nonEmptyText, password } from '../utils/schemas.js';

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
  locationIds: z.array(id).max(200),
});

router.get('/', async (_req, res) => {
  const all = await listUsers();
  res.json({ users: all.map(userToPublic) });
});

router.post('/', async (req, res) => {
  const fields = parse(createBody, req.body);
  // A duplicate email is a 409 from the unique index (see the error handler).
  const user = await createUser({ ...fields, updatedBy: req.user.id });
  res.status(201).json({ user: userToPublic(user) });
});

// Replaces a staff member's full set of assigned locations. Sending the whole
// set (rather than add/remove calls) makes the request idempotent and keeps the
// UI a simple checklist. Delete-then-insert runs in one transaction, so nobody
// ever sees the staff member with half a set.
router.put('/:id/locations', async (req, res) => {
  const { locationIds } = parse(assignmentsBody, req.body);
  const uniqueIds = [...new Set(locationIds)];

  await db.transaction(async (tx) => {
    const user = await findUserById(req.params.id, tx);
    if (!user) throw HttpError.notFound('User not found');
    if (user.role !== ROLES.STAFF) {
      throw HttpError.badRequest('Only staff are assigned to locations; managers can act at every location');
    }

    if (uniqueIds.length) {
      const found = await tx.$count(locations, inArray(locations.id, uniqueIds));
      if (found !== uniqueIds.length) throw HttpError.badRequest('One or more locations do not exist');
    }

    await tx.delete(userLocations).where(eq(userLocations.userId, user.id));
    if (uniqueIds.length) {
      await tx.insert(userLocations).values(uniqueIds.map((locationId) => ({ userId: user.id, locationId })));
    }
    // updatedBy/updatedAt on the user: the realtime feed reports who changed it.
    await tx.update(users).set({ updatedBy: req.user.id, updatedAt: new Date() }).where(eq(users.id, user.id));
  });

  res.json({ user: userToPublic(await findUserById(req.params.id)) });
});

export default router;
