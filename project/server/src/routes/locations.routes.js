import { Router } from 'express';
import { z } from 'zod';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { LOCATION_TYPES, locations, userLocations, users } from '../db/schema.js';
import { canActAt, ROLES } from '../db/users.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../utils/HttpError.js';
import { parse } from '../utils/validate.js';
import { nonEmptyText } from '../utils/schemas.js';

const router = Router();
router.use(requireAuth);

const createBody = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{1,12}$/, 'Code must be 1-12 letters, digits or dashes'),
  name: nonEmptyText(80),
  type: z.enum(LOCATION_TYPES),
  address: z.string().trim().max(200).optional().default(''),
});
// Code is fixed once created (used in CSV files); everything else is editable.
const updateBody = createBody.omit({ code: true }).partial();

const toPublic = (loc, staff) => ({
  id: loc.id,
  code: loc.code,
  name: loc.name,
  type: loc.type,
  address: loc.address,
  ...(staff ? { staff } : {}),
});

// Everyone can see every location (staff need the list to pick a transfer
// destination). `assignedToMe` tells the UI where this user can record.
// Managers also get the assigned staff for each location.
router.get('/', async (req, res) => {
  const all = await db.select().from(locations).orderBy(sql`lower(${locations.name})`, locations.id);

  let staffByLocation = null;
  if (req.user.role === ROLES.MANAGER) {
    const links = await db
      .select({ locationId: userLocations.locationId, id: users.id, name: users.name, email: users.email })
      .from(userLocations)
      .innerJoin(users, eq(users.id, userLocations.userId))
      .where(eq(users.role, ROLES.STAFF))
      .orderBy(users.name);
    staffByLocation = new Map();
    for (const { locationId, ...person } of links) {
      if (!staffByLocation.has(locationId)) staffByLocation.set(locationId, []);
      staffByLocation.get(locationId).push(person);
    }
  }

  res.json({
    locations: all.map((loc) => ({
      ...toPublic(loc, staffByLocation ? staffByLocation.get(loc.id) || [] : null),
      assignedToMe: canActAt(req.user, loc.id),
    })),
  });
});

// Code and name clashes are 409s from the unique indexes (error handler).
router.post('/', requireRole(ROLES.MANAGER), async (req, res) => {
  const body = parse(createBody, req.body);
  const [location] = await db
    .insert(locations)
    .values({ ...body, updatedBy: req.user.id })
    .returning();
  res.status(201).json({ location: toPublic(location) });
});

router.patch('/:id', requireRole(ROLES.MANAGER), async (req, res) => {
  const body = parse(updateBody, req.body);
  const [location] = await db
    .update(locations)
    .set({ ...body, updatedBy: req.user.id, updatedAt: new Date() })
    .where(eq(locations.id, req.params.id))
    .returning();
  if (!location) throw HttpError.notFound('Location not found');
  res.json({ location: toPublic(location) });
});

export default router;
