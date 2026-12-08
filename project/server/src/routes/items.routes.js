import { Router } from 'express';
import { z } from 'zod';
import { Item, UNITS } from '../models/Item.js';
import { ROLES } from '../models/User.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../utils/HttpError.js';
import { parse } from '../utils/validate.js';
import { nonEmptyText, objectId } from '../utils/schemas.js';
import { addNote, createItem, itemTimeline, setArchived, updateItem } from '../services/itemService.js';
import { movementHistory, onHandByLocation, recordMovement } from '../services/stockService.js';
import { Location } from '../models/Location.js';
import { listItems } from '../services/itemQueryService.js';

const router = Router();
router.use(requireAuth);

const createBody = z.object({
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9._-]{0,39}$/, 'SKU must be 1-40 letters, digits, dots, dashes or underscores'),
  name: nonEmptyText(120),
  description: z.string().trim().max(1000).optional().default(''),
  unit: z.enum(UNITS),
  reorderLevel: z.number().int().min(0),
  category: objectId,
});
// SKU is immutable, so it's not accepted on update.
const updateBody = createBody.omit({ sku: true }).partial().strict();

export function itemToPublic(item) {
  const category = item.category;
  return {
    id: item._id.toString(),
    sku: item.sku,
    name: item.name,
    description: item.description,
    unit: item.unit,
    reorderLevel: item.reorderLevel,
    category: category?._id
      ? { id: category._id.toString(), name: category.name }
      : { id: category.toString() },
    archived: item.archived,
    archivedAt: item.archivedAt,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

// Query-string values arrive as strings, so numbers and booleans are coerced here.
const listQuery = z
  .object({
    q: z.string().trim().max(100).optional(),
    category: objectId.optional(),
    location: objectId.optional(),
    // 'false' = active only (the default day-to-day list), 'true' = archived only, 'all' = both.
    archived: z.enum(['false', 'true', 'all']).default('false'),
    lowStock: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
    sort: z.enum(['name', 'onHand', 'reorderLevel']).default('name'),
    dir: z.enum(['asc', 'desc']).default('asc'),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();

router.get('/', async (req, res) => {
  const query = parse(listQuery, req.query);
  const result = await listItems(query);
  res.json({
    items: result.rows.map((row) => ({
      ...itemToPublic(row),
      onHand: row.onHand,
      ...(query.location ? { locationOnHand: row.locationOnHand } : {}),
      lowStock: row.lowStock,
    })),
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
    totalPages: result.totalPages,
  });
});

router.get('/:id', async (req, res) => {
  const item = await Item.findById(req.params.id).populate('category', 'name');
  if (!item) throw HttpError.notFound('Item not found');
  res.json({ item: itemToPublic(item) });
});

router.post('/', requireRole(ROLES.MANAGER), async (req, res) => {
  const body = parse(createBody, req.body);
  const item = await createItem(body, req.user);
  await item.populate('category', 'name');
  res.status(201).json({ item: itemToPublic(item) });
});

router.patch('/:id', requireRole(ROLES.MANAGER), async (req, res) => {
  const body = parse(updateBody, req.body);
  const item = await updateItem(req.params.id, body, req.user);
  await item.populate('category', 'name');
  res.json({ item: itemToPublic(item) });
});

router.post('/:id/archive', requireRole(ROLES.MANAGER), async (req, res) => {
  const item = await setArchived(req.params.id, true, req.user);
  await item.populate('category', 'name');
  res.json({ item: itemToPublic(item) });
});

router.post('/:id/restore', requireRole(ROLES.MANAGER), async (req, res) => {
  const item = await setArchived(req.params.id, false, req.user);
  await item.populate('category', 'name');
  res.json({ item: itemToPublic(item) });
});

// ---- Stock movements (the ledger) ----

// Whole units only: fractional quantities would make the ledger sum
// subject to floating-point drift. See docs/decisions.md.
const qty = z.number().int('Quantity must be a whole number').max(1_000_000);
const note = z.string().trim().max(500).optional();

const movementBody = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('receipt'), quantity: qty.positive(), location: objectId, note }).strict(),
  z.object({ kind: z.literal('issue'), quantity: qty.positive(), location: objectId, note }).strict(),
  z
    .object({ kind: z.literal('transfer'), quantity: qty.positive(), location: objectId, toLocation: objectId, note })
    .strict()
    .refine((b) => b.location !== b.toLocation, {
      message: 'Source and destination must be different',
      path: ['toLocation'],
    }),
  z
    .object({
      kind: z.literal('adjustment'),
      // Signed: +5 found on recount, -3 damaged.
      quantity: qty.refine((n) => n !== 0, 'Adjustment cannot be zero'),
      location: objectId,
      reason: z.string({ error: 'An adjustment needs a reason' }).trim().min(1, 'An adjustment needs a reason').max(500),
      note,
    })
    .strict(),
]);

const locRef = (loc) => (loc ? { id: loc._id.toString(), code: loc.code, name: loc.name } : null);

function movementToPublic(m) {
  return {
    id: m._id.toString(),
    kind: m.kind,
    quantity: m.quantity,
    location: locRef(m.location),
    toLocation: locRef(m.toLocation),
    netChange: m.netChange,
    totalAfter: m.totalAfter,
    reason: m.reason ?? null,
    note: m.note ?? null,
    recordedBy: m.recordedBy ? { id: m.recordedBy._id.toString(), name: m.recordedBy.name } : null,
    createdAt: m.createdAt,
  };
}

// On hand per location plus the total. Locations with zero are included so
// the UI can show every location, and so staff can see where stock can go.
router.get('/:id/stock', async (req, res) => {
  const exists = await Item.exists({ _id: req.params.id });
  if (!exists) throw HttpError.notFound('Item not found');

  const [onHand, locations] = await Promise.all([
    onHandByLocation(req.params.id),
    Location.find().sort({ code: 1 }).lean(),
  ]);
  const byLocation = locations.map((loc) => ({
    location: locRef(loc),
    quantity: onHand.get(loc._id.toString()) || 0,
  }));
  const total = byLocation.reduce((sum, row) => sum + row.quantity, 0);
  res.json({ total, byLocation });
});

router.get('/:id/movements', async (req, res) => {
  const exists = await Item.exists({ _id: req.params.id });
  if (!exists) throw HttpError.notFound('Item not found');
  const movements = await movementHistory(req.params.id);
  res.json({ movements: movements.map(movementToPublic) });
});

// Open to staff and managers; recordMovement enforces kind and location rules.
router.post('/:id/movements', async (req, res) => {
  const body = parse(movementBody, req.body);
  const movement = await recordMovement(req.params.id, body, req.user);
  await movement.populate([
    { path: 'location', select: 'code name' },
    { path: 'toLocation', select: 'code name' },
    { path: 'recordedBy', select: 'name' },
  ]);
  res.status(201).json({ movement: movementToPublic(movement) });
});

// ---- Timeline and notes (goal 9) ----
//
// There is deliberately no route to edit or delete a timeline entry, for any
// role: the history is append-only end to end (no route here, and the
// ItemEvent model refuses updates and deletes underneath).

const noteBody = z.object({ text: nonEmptyText(1000) }).strict();

function eventToPublic(e) {
  return {
    id: e._id.toString(),
    type: e.type,
    at: e.at,
    actor: e.actor?._id ? { id: e.actor._id.toString(), name: e.actor.name, role: e.actor.role } : null,
    ...(e.changes?.length ? { changes: e.changes.map(({ field, from, to }) => ({ field, from, to })) } : {}),
    ...(e.type === 'note' ? { note: e.note } : {}),
  };
}

router.get('/:id/timeline', async (req, res) => {
  const events = await itemTimeline(req.params.id);
  res.json({ events: events.map(eventToPublic) });
});

router.post('/:id/notes', async (req, res) => {
  const { text } = parse(noteBody, req.body);
  const event = await addNote(req.params.id, text, req.user);
  res.status(201).json({ event: eventToPublic(event) });
});

export default router;
