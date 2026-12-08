import mongoose from 'mongoose';
import { Item } from '../models/Item.js';
import { Location } from '../models/Location.js';
import { Category } from '../models/Category.js';
import { User } from '../models/User.js';
import { StockMovement } from '../models/StockMovement.js';
import { ROOMS } from './socket.js';

/**
 * Turns database changes into realtime events.
 *
 * A MongoDB change stream (needs a replica set; Atlas and our local rs0 both
 * are) reports every insert, update and delete on the watched collections,
 * whoever made it: the API, the seed script, or someone editing in Compass.
 * Each change becomes one event:
 *
 *   { collection, op, docId, itemId?, actorId?, at, notifications: [...] }
 *
 * `collection` tells clients what to refetch (synchronisation); the optional
 * `notifications` are the human-readable popups. Clients skip popups whose
 * actorId is themselves, since they already saw their own success message.
 *
 * Changes are handled one at a time, in order. If the stream breaks, it is
 * reopened from the last resume token so nothing is missed; if that is no
 * longer possible, every client is told to resync everything.
 */

const WATCHED = ['stockmovements', 'itemevents', 'items', 'categories', 'locations', 'users'];

const FIELD_LABELS = {
  name: 'name',
  description: 'description',
  unit: 'unit',
  reorderLevel: 'reorder level',
  category: 'category',
};

const id = (v) => (v ? v.toString() : null);
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
const updatedKeys = (change) => Object.keys(change.updateDescription?.updatedFields || {}).map((k) => k.split('.')[0]);

async function nameOf(Model, docId, field = 'name') {
  if (!docId) return null;
  const doc = await Model.findById(docId).select(field).lean();
  return doc?.[field] ?? null;
}

// Last known name/actor of categories and locations, because a delete event
// carries only the id.
const lastKnown = new Map();
const remember = (doc) => doc && lastKnown.set(id(doc._id), { name: doc.name, code: doc.code, by: id(doc.updatedBy) });

async function movementEvent(change) {
  const m = change.fullDocument;
  if (change.operationType !== 'insert' || !m) return null;

  const [item, from, to, actor, totals] = await Promise.all([
    Item.findById(m.item).select('sku name unit reorderLevel lowStockDismissal').lean(),
    nameOf(Location, m.location, 'code'),
    nameOf(Location, m.toLocation, 'code'),
    nameOf(User, m.recordedBy),
    StockMovement.aggregate([
      { $match: { item: m.item } },
      { $unwind: '$effects' },
      { $group: { _id: null, total: { $sum: '$effects.delta' } } },
    ]),
  ]);
  if (!item) return null;

  const net = m.effects.reduce((sum, e) => sum + e.delta, 0);
  const what = `${item.name} (${item.sku})`;
  const by = actor ? ` · ${actor}` : '';
  const link = `/items/${id(item._id)}`;
  const describe = {
    receipt: { level: 'success', title: 'Stock received', body: `${signed(m.quantity)} ${item.unit} of ${what} at ${from}${by}` },
    issue: { level: 'info', title: 'Stock issued', body: `${signed(-m.quantity)} ${item.unit} of ${what} from ${from}${by}` },
    transfer: { level: 'info', title: 'Stock transferred', body: `${m.quantity} ${item.unit} of ${what}, ${from} → ${to}${by}` },
    adjustment: {
      level: 'warning',
      title: 'Stock adjusted',
      body: `${signed(m.quantity)} ${item.unit} of ${what} at ${from}${m.reason ? `: ${m.reason}` : ''}${by}`,
    },
  }[m.kind];

  const notifications = [{ ...describe, link }];
  const total = totals[0]?.total ?? 0;
  // Only when this movement took stock down, so a top-up that is still low
  // does not re-alert; and not while a manager has dismissed the alert.
  if (net < 0 && total <= item.reorderLevel && !item.lowStockDismissal) {
    notifications.push({
      level: 'error',
      title: 'Low stock',
      body: `${what} is at ${total} ${item.unit}, reorder level ${item.reorderLevel}`,
      link: '/alerts',
      important: true, // shown even to the person who caused it
    });
  }
  return { itemId: id(item._id), actorId: id(m.recordedBy), notifications };
}

async function itemEventEvent(change) {
  const e = change.fullDocument;
  if (change.operationType !== 'insert' || !e) return null;
  const [item, actor] = await Promise.all([Item.findById(e.item).select('sku name').lean(), nameOf(User, e.actor)]);
  if (!item) return null;

  const what = `${item.name} (${item.sku})`;
  const by = actor ? ` · ${actor}` : '';
  const fields = (e.changes || []).map((c) => FIELD_LABELS[c.field] || c.field);
  const describe = {
    created: { level: 'success', title: 'Item created', body: `${what}${by}` },
    updated: { level: 'info', title: 'Item updated', body: `${what}: changed ${fields.join(', ') || 'details'}${by}` },
    archived: { level: 'warning', title: 'Item archived', body: `${what}${by}` },
    restored: { level: 'success', title: 'Item restored', body: `${what}${by}` },
    note: { level: 'info', title: 'Note added', body: `${what}: “${(e.note || '').slice(0, 80)}”${by}` },
  }[e.type];
  if (!describe) return null;
  return { itemId: id(item._id), actorId: id(e.actor), notifications: [{ ...describe, link: `/items/${id(item._id)}` }] };
}

// Items: mostly synchronisation only. Their notifications come from
// itemevents, which say who did what; movements bump Item.ledgerSeq, which is
// not news. The exception is a manager dismissing a low-stock alert, which is
// stored on the item and has no timeline entry.
async function itemEvent(change) {
  const keys = updatedKeys(change);
  if (change.operationType === 'update' && keys.every((k) => k === 'ledgerSeq')) return null;
  const base = { itemId: id(change.documentKey._id) };

  const item = change.fullDocument;
  const dismissal = item?.lowStockDismissal;
  // Dismissed now (not merely re-armed by a movement, which clears it to null).
  if (!keys.includes('lowStockDismissal') || !dismissal) return base;
  const actor = await nameOf(User, dismissal.by);
  return {
    ...base,
    actorId: id(dismissal.by),
    notifications: [
      {
        level: 'info',
        title: 'Low-stock alert dismissed',
        body: `${item.name} (${item.sku})${actor ? ` · ${actor}` : ''}`,
        link: '/alerts',
      },
    ],
  };
}

async function catalogEvent(change, kind) {
  const doc = change.fullDocument;
  const docId = id(change.documentKey._id);
  const before = lastKnown.get(docId);
  if (doc) remember(doc);

  const actorId = id(doc?.updatedBy) ?? before?.by ?? null;
  const actor = await nameOf(User, actorId);
  const by = actor ? ` · ${actor}` : '';
  const label = kind === 'category' ? doc?.name ?? before?.name : `${doc?.code ?? before?.code} · ${doc?.name ?? before?.name}`;
  const Kind = kind === 'category' ? 'Category' : 'Location';
  const link = kind === 'category' ? '/categories' : '/locations';

  let n = null;
  if (change.operationType === 'insert') n = { level: 'success', title: `${Kind} added`, body: `${label}${by}` };
  if (change.operationType === 'delete') n = { level: 'warning', title: `${Kind} deleted`, body: `${label ?? 'One'}${by}` };
  if (change.operationType === 'update' || change.operationType === 'replace') {
    const keys = updatedKeys(change).filter((k) => !['updatedBy', 'updatedAt'].includes(k));
    if (keys.length) {
      const renamed = kind === 'category' && before?.name && doc && before.name !== doc.name;
      n = renamed
        ? { level: 'info', title: 'Category renamed', body: `${before.name} → ${doc.name}${by}` }
        : { level: 'info', title: `${Kind} updated`, body: `${label}${by}` };
    }
  }
  return { actorId, notifications: n ? [{ ...n, link }] : [] };
}

// Users are never broadcast. Managers hear about new accounts; each person
// hears about changes to their own account; sessions are dropped when the
// password, role or active flag changes so they re-authenticate.
async function handleUser(io, change, base) {
  const docId = id(change.documentKey._id);
  const doc = change.fullDocument;
  const op = change.operationType;

  if (op === 'insert' && doc) {
    const creator = await nameOf(User, doc.updatedBy);
    const n = creator
      ? { level: 'info', title: 'User added', body: `${doc.name} (${doc.role}) · ${creator}` }
      : { level: 'success', title: 'New sign-up', body: `${doc.name} joined as ${doc.role} and needs a location` };
    io.to(ROOMS.managers).emit('change', { ...base, actorId: id(doc.updatedBy), notifications: [{ ...n, link: '/staff' }] });
    return;
  }

  io.to(ROOMS.managers).emit('change', { ...base, notifications: [] });
  if (op === 'delete') {
    io.in(ROOMS.user(docId)).disconnectSockets(true);
    return;
  }

  const keys = updatedKeys(change);
  const notifications = [];
  if (keys.includes('assignedLocations') && doc) {
    const codes = await Location.find({ _id: { $in: doc.assignedLocations } }).select('code').lean();
    notifications.push({
      level: 'info',
      title: 'Your locations changed',
      body: codes.length
        ? `You can now record stock at ${codes.map((c) => c.code).sort().join(', ')}`
        : 'You are no longer assigned to any location',
      link: '/locations',
    });
  }
  io.to(ROOMS.user(docId)).emit('change', { ...base, collection: 'me', actorId: id(doc?.updatedBy), notifications });

  // Give the message a moment to arrive, then make every session for this
  // user reconnect, so the handshake re-checks token and role.
  if (keys.some((k) => ['passwordChangedAt', 'active', 'role'].includes(k))) {
    setTimeout(() => io.in(ROOMS.user(docId)).disconnectSockets(true), 300);
  }
}

async function handle(io, change) {
  const collection = change.ns.coll;
  const base = {
    collection,
    op: change.operationType,
    docId: id(change.documentKey?._id),
    at: change.wallTime ?? new Date(),
    notifications: [],
  };

  if (collection === 'users') return handleUser(io, change, base);

  let extra;
  if (collection === 'stockmovements') extra = await movementEvent(change);
  else if (collection === 'itemevents') extra = await itemEventEvent(change);
  else if (collection === 'items') extra = await itemEvent(change);
  else if (collection === 'categories') extra = await catalogEvent(change, 'category');
  else if (collection === 'locations') extra = await catalogEvent(change, 'location');

  // Deletes of append-only records only happen in a seed reset: sync, no popup.
  if (extra === null && change.operationType !== 'delete') return;
  io.to(ROOMS.all).emit('change', { ...base, ...(extra || {}) });
}

export function startChangeFeed(io) {
  let stream = null;
  let resumeAfter = null;
  let stopped = false;
  let retryMs = 1000;
  let queue = Promise.resolve();

  const open = () => {
    if (stopped) return;
    const pipeline = [{ $match: { 'ns.coll': { $in: WATCHED }, operationType: { $in: ['insert', 'update', 'replace', 'delete'] } } }];
    stream = mongoose.connection.watch(pipeline, {
      fullDocument: 'updateLookup',
      ...(resumeAfter ? { resumeAfter } : {}),
    });

    stream.on('change', (change) => {
      resumeAfter = change._id;
      retryMs = 1000;
      // One at a time, in order, and one bad change never stops the feed.
      queue = queue.then(() => handle(io, change)).catch((err) => console.error('[realtime] could not handle change:', err));
    });

    stream.on('error', (err) => {
      if (stopped) return;
      console.error('[realtime] change stream error:', err.message);
      // The oplog no longer has our resume point: start fresh and tell
      // clients to refetch everything they show.
      if (err.code === 286 || /ChangeStreamHistoryLost|resume/i.test(err.message)) {
        resumeAfter = null;
        io.to(ROOMS.all).emit('change', { collection: '*', op: 'resync', notifications: [] });
      }
      stream?.close().catch(() => {});
      setTimeout(open, retryMs);
      retryMs = Math.min(retryMs * 2, 30000);
    });
  };

  // Names for delete events, before the first change arrives.
  Promise.all([Category.find().lean(), Location.find().lean()])
    .then(([cats, locs]) => [...cats, ...locs].forEach(remember))
    .catch(() => {})
    .finally(open);

  return {
    // For tests: resolves once the stream is open and listening.
    ready: () =>
      new Promise((resolve) => {
        const check = () => (stream ? resolve() : setTimeout(check, 20));
        check();
      }),
    close: async () => {
      stopped = true;
      await stream?.close().catch(() => {});
      await queue;
    },
  };
}
