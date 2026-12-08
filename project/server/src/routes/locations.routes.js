import { Router } from 'express';
import { z } from 'zod';
import { Location, LOCATION_TYPES } from '../models/Location.js';
import { User, ROLES } from '../models/User.js';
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
  id: loc._id.toString(),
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
  const locations = await Location.find().collation({ locale: 'en', strength: 2 }).sort({ name: 1 });

  let staffByLocation = null;
  if (req.user.role === ROLES.MANAGER) {
    const staff = await User.find({ role: ROLES.STAFF, assignedLocations: { $exists: true, $ne: [] } })
      .select('name email assignedLocations')
      .lean();
    staffByLocation = new Map();
    for (const s of staff) {
      for (const locId of s.assignedLocations) {
        const key = locId.toString();
        if (!staffByLocation.has(key)) staffByLocation.set(key, []);
        staffByLocation.get(key).push({ id: s._id.toString(), name: s.name, email: s.email });
      }
    }
  }

  res.json({
    locations: locations.map((loc) => ({
      ...toPublic(loc, staffByLocation ? staffByLocation.get(loc._id.toString()) || [] : null),
      assignedToMe: req.user.canActAt(loc._id),
    })),
  });
});

router.post('/', requireRole(ROLES.MANAGER), async (req, res) => {
  const body = parse(createBody, req.body);
  const location = await Location.create({ ...body, updatedBy: req.user._id });
  res.status(201).json({ location: toPublic(location) });
});

router.patch('/:id', requireRole(ROLES.MANAGER), async (req, res) => {
  const body = parse(updateBody, req.body);
  const location = await Location.findByIdAndUpdate(req.params.id, { ...body, updatedBy: req.user._id }, {
    returnDocument: 'after',
    runValidators: true,
  });
  if (!location) throw HttpError.notFound('Location not found');
  res.json({ location: toPublic(location) });
});

export default router;
