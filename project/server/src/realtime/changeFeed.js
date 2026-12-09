import { asc, eq } from 'drizzle-orm';
import { env } from '../config/env.js';
import { db, sql } from '../db/client.js';
import { itemEvents, items, locations, userLocations, users } from '../db/schema.js';
import { totalOnHand } from '../db/stock.js';
import { ROOMS } from './socket.js';

/**
 * Turns database changes into realtime events.
 *
 * Triggers on every table (migrations/0002_change_notifications.sql) send a
 * Postgres NOTIFY when a transaction commits, whoever made the change: the
 * API, the seed script, or someone editing in the Supabase dashboard. This
 * module LISTENs on that channel and turns each change into one event:
 *
 *   { collection, op, docId, itemId?, actorId?, at, notifications: [...] }
 *
 * `collection` tells clients what to refetch (synchronisation); the optional
 * `notifications` are the human-readable popups. Clients skip popups whose
 * actorId is themselves, since they already saw their own success message.
 *
 * Changes are handled one at a time, in order. NOTIFY has no replay, so if
 * the listening connection drops, every client is told to resync everything
 * once it is back.
 */

// Table name -> the collection name clients already know (client syncBus).
const COLLECTIONS = {
  stock_movements: 'stockmovements',
  item_events: 'itemevents',
  items: 'items',
  categories: 'categories',
  locations: 'locations',
  users: 'users',
  user_locations: 'users',
};

const FIELD_LABELS = {
  name: 'name',
  description: 'description',
  unit: 'unit',
  reorderLevel: 'reorder level',
  category: 'category',
};

const signed = (n) => (n > 0 ? `+${n}` : `${n}`);

// Columns whose value differs between the old and new row of an update.
const changedKeys = ({ old: before, new: after }) =>
  before && after ? Object.keys(after).filter((k) => JSON.stringify(after[k]) !== JSON.stringify(before[k])) : [];

async function nameOf(table, id, column = 'name') {
  if (!id) return null;
  const [row] = await db.select({ value: table[column] }).from(table).where(eq(table.id, id));
  return row?.value ?? null;
}

async function movementEvent(change) {
  const m = change.new;
  if (change.op !== 'insert' || !m) return null;

  const [[item], from, to, actor, total] = await Promise.all([
    db
      .select({
        id: items.id,
        sku: items.sku,
        name: items.name,
        unit: items.unit,
        reorderLevel: items.reorderLevel,
        dismissedAt: items.lowStockDismissedAt,
      })
      .from(items)
      .where(eq(items.id, m.item_id)),
    nameOf(locations, m.location_id, 'code'),
    nameOf(locations, m.to_location_id, 'code'),
    nameOf(users, m.recorded_by),
    totalOnHand(m.item_id),
  ]);
  if (!item) return null;

  const net = m.kind === 'issue' ? -m.quantity : m.kind === 'transfer' ? 0 : m.quantity;
  const what = `${item.name} (${item.sku})`;
  const by = actor ? ` · ${actor}` : '';
  const link = `/items/${item.id}`;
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
  // Only when this movement took stock down, so a top-up that is still low
  // does not re-alert; and not while a manager has dismissed the alert.
  if (net < 0 && total <= item.reorderLevel && !item.dismissedAt) {
    notifications.push({
      level: 'error',
      title: 'Low stock',
      body: `${what} is at ${total} ${item.unit}, reorder level ${item.reorderLevel}`,
      link: '/alerts',
      important: true, // shown even to the person who caused it
    });
  }
  return { itemId: item.id, actorId: m.recorded_by, notifications };
}

async function itemEventEvent(change) {
  const e = change.new;
  if (change.op !== 'insert' || !e) return null;
  // Note text and the list of changes are left out of the NOTIFY payload.
  const [[full], [item], actor] = await Promise.all([
    db.select({ note: itemEvents.note, changes: itemEvents.changes }).from(itemEvents).where(eq(itemEvents.id, e.id)),
    db.select({ id: items.id, sku: items.sku, name: items.name }).from(items).where(eq(items.id, e.item_id)),
    nameOf(users, e.actor_id),
  ]);
  if (!item) return null;

  const what = `${item.name} (${item.sku})`;
  const by = actor ? ` · ${actor}` : '';
  const fields = (full?.changes || []).map((c) => FIELD_LABELS[c.field] || c.field);
  const describe = {
    created: { level: 'success', title: 'Item created', body: `${what}${by}` },
    updated: { level: 'info', title: 'Item updated', body: `${what}: changed ${fields.join(', ') || 'details'}${by}` },
    archived: { level: 'warning', title: 'Item archived', body: `${what}${by}` },
    restored: { level: 'success', title: 'Item restored', body: `${what}${by}` },
    note: { level: 'info', title: 'Note added', body: `${what}: “${(full?.note || '').slice(0, 80)}”${by}` },
  }[e.type];
  if (!describe) return null;
  return { itemId: item.id, actorId: e.actor_id, notifications: [{ ...describe, link: `/items/${item.id}` }] };
}

// Items: mostly synchronisation only. Their notifications come from
// item_events, which say who did what. The exception is a manager dismissing
// a low-stock alert, which is stored on the item and has no timeline entry.
async function itemEvent(change) {
  const keys = changedKeys(change);
  if (change.op === 'update' && keys.length === 0) return null;
  const item = change.new ?? change.old;
  const base = { itemId: item.id };

  // Dismissed now (not merely re-armed by a movement, which clears it to null).
  if (!keys.includes('low_stock_dismissed_at') || !item.low_stock_dismissed_at) return base;
  const actor = await nameOf(users, item.low_stock_dismissed_by);
  return {
    ...base,
    actorId: item.low_stock_dismissed_by,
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

// Categories and locations. Routes stamp updated_by just before a delete, so
// the old row of a delete still says who did it.
async function catalogEvent(change, kind) {
  const doc = change.new;
  const before = change.old;
  const row = doc ?? before;
  const actorId = row.updated_by ?? null;
  const actor = await nameOf(users, actorId);
  const by = actor ? ` · ${actor}` : '';
  const label = kind === 'category' ? row.name : `${row.code} · ${row.name}`;
  const Kind = kind === 'category' ? 'Category' : 'Location';
  const link = kind === 'category' ? '/categories' : '/locations';

  let n = null;
  if (change.op === 'insert') n = { level: 'success', title: `${Kind} added`, body: `${label}${by}` };
  if (change.op === 'delete') n = { level: 'warning', title: `${Kind} deleted`, body: `${label}${by}` };
  if (change.op === 'update') {
    const keys = changedKeys(change).filter((k) => !['updated_by', 'updated_at'].includes(k));
    // Only who/when changed (the stamp before a delete): nothing to tell.
    if (!keys.length) return null;
    n =
      kind === 'category' && keys.includes('name')
        ? { level: 'info', title: 'Category renamed', body: `${before.name} → ${doc.name}${by}` }
        : { level: 'info', title: `${Kind} updated`, body: `${label}${by}` };
  }
  return { actorId, notifications: n ? [{ ...n, link }] : [] };
}

// Users are never broadcast. Managers hear about new accounts; each person
// hears about changes to their own account; sessions are dropped when the
// password, role or active flag changes so they re-authenticate.
// Looks up what it needs, then returns the function that sends.
async function handleUser(io, change, base) {
  const doc = change.new;
  const userId = (doc ?? change.old).id;

  if (change.op === 'insert') {
    const creator = await nameOf(users, doc.updated_by);
    const n = creator
      ? { level: 'info', title: 'User added', body: `${doc.name} (${doc.role}) · ${creator}` }
      : { level: 'success', title: 'New sign-up', body: `${doc.name} joined as ${doc.role} and needs a location` };
    return () =>
      io.to(ROOMS.managers).emit('change', { ...base, actorId: doc.updated_by, notifications: [{ ...n, link: '/staff' }] });
  }
  return () => sendUserChange(io, change, base, userId);
}

function sendUserChange(io, change, base, userId) {
  const doc = change.new;
  io.to(ROOMS.managers).emit('change', { ...base, notifications: [] });
  if (change.op === 'delete') {
    io.in(ROOMS.user(userId)).disconnectSockets(true);
    return;
  }

  // Only the who/when stamp changed: that is the location assignment route,
  // and handleAssignment sends this person one worded message for it.
  const keys = changedKeys(change);
  if (keys.every((k) => k === 'updated_by' || k === 'updated_at')) return;
  io.to(ROOMS.user(userId)).emit('change', { ...base, collection: 'me', actorId: doc.updated_by, notifications: [] });

  // Give the message a moment to arrive, then make every session for this
  // user reconnect, so the handshake re-checks token and role.
  if (keys.some((k) => ['password_changed_at', 'active', 'role'].includes(k))) {
    setTimeout(() => io.in(ROOMS.user(userId)).disconnectSockets(true), 300);
  }
}

// Assignments arrive as one row per location added or removed. A burst for
// the same person (one "replace my locations" request) becomes ONE message,
// sent once the burst has settled, listing where they can now record stock.
const pendingAssignments = new Map();
const ASSIGNMENT_SETTLE_MS = 150;

function handleAssignment(io, change, base) {
  const userId = (change.new ?? change.old).user_id;
  io.to(ROOMS.managers).emit('change', { ...base, docId: userId, notifications: [] });

  clearTimeout(pendingAssignments.get(userId));
  pendingAssignments.set(
    userId,
    setTimeout(async () => {
      pendingAssignments.delete(userId);
      try {
        const [rows, [user]] = await Promise.all([
          db
            .select({ code: locations.code })
            .from(userLocations)
            .innerJoin(locations, eq(locations.id, userLocations.locationId))
            .where(eq(userLocations.userId, userId))
            .orderBy(asc(locations.code)),
          db.select({ updatedBy: users.updatedBy }).from(users).where(eq(users.id, userId)),
        ]);
        io.to(ROOMS.user(userId)).emit('change', {
          ...base,
          collection: 'me',
          op: 'update',
          docId: userId,
          actorId: user?.updatedBy ?? null,
          notifications: [
            {
              level: 'info',
              title: 'Your locations changed',
              body: rows.length
                ? `You can now record stock at ${rows.map((r) => r.code).join(', ')}`
                : 'You are no longer assigned to any location',
              link: '/locations',
            },
          ],
        });
      } catch (err) {
        console.error('[realtime] could not announce assignment change:', err);
      }
    }, ASSIGNMENT_SETTLE_MS)
  );
}

// A CSV import announces itself once, not per row (migration 0003): one
// refresh of whatever it touched and one popup with the count.
async function bulkImportEvent(change) {
  const actor = await nameOf(users, change.actor_id);
  const by = actor ? ` · ${actor}` : '';
  const n = change.count;
  const receipts = change.kind === 'receipts';
  return {
    collection: receipts ? 'stockmovements' : 'items',
    op: 'insert',
    docId: null,
    at: change.at,
    actorId: change.actor_id,
    notifications: [
      receipts
        ? { level: 'success', title: 'Receipts imported', body: `${n} receipt${n === 1 ? '' : 's'} from a CSV file${by}`, link: '/items' }
        : { level: 'success', title: 'Items imported', body: `${n} new item${n === 1 ? '' : 's'} from a CSV file${by}`, link: '/items' },
    ],
  };
}

// Does the lookups for one change and returns the function that sends its
// event (or nothing to send).
async function prepare(io, change) {
  if (change.table === 'bulk_import') {
    const event = await bulkImportEvent(change);
    return () => io.to(ROOMS.all).emit('change', event);
  }
  const collection = COLLECTIONS[change.table];
  if (!collection) return null;
  const row = change.new ?? change.old;
  const base = { collection, op: change.op, docId: row?.id ?? null, at: change.at, notifications: [] };

  if (change.table === 'users') return handleUser(io, change, base);
  if (change.table === 'user_locations') return () => handleAssignment(io, change, base);

  let extra;
  if (change.table === 'stock_movements') extra = await movementEvent(change);
  else if (change.table === 'item_events') extra = await itemEventEvent(change);
  else if (change.table === 'items') extra = await itemEvent(change);
  else if (change.table === 'categories') extra = await catalogEvent(change, 'category');
  else if (change.table === 'locations') extra = await catalogEvent(change, 'location');

  if (extra === null) return null;
  return () => io.to(ROOMS.all).emit('change', { ...base, ...extra });
}

export function startChangeFeed(io) {
  const channel = `${env.dbSchema}_changes`;
  let queue = Promise.resolve();
  let listening = false;

  const onNotify = (payload) => {
    let change;
    try {
      change = JSON.parse(payload);
    } catch {
      return;
    }
    // Lookups for every change start at once (each is a round trip to the
    // database), but events go out one at a time in commit order. One bad
    // change never stops the feed.
    const ready = prepare(io, change).catch((err) => {
      console.error('[realtime] could not handle change:', err);
      return null;
    });
    queue = queue
      .then(() => ready)
      .then((send) => send?.())
      .catch((err) => console.error('[realtime] could not send change:', err));
  };

  // Called on the first LISTEN and again each time the driver re-establishes
  // the listening connection. Anything committed while it was down was missed.
  const onListen = () => {
    if (listening) io.to(ROOMS.all).emit('change', { collection: '*', op: 'resync', notifications: [] });
    listening = true;
  };

  const subscription = sql.listen(channel, onNotify, onListen);
  subscription.catch((err) => console.error('[realtime] could not listen for changes:', err.message));

  return {
    // For tests: resolves once LISTEN is active.
    ready: () => subscription.then(() => undefined),
    close: async () => {
      for (const timer of pendingAssignments.values()) clearTimeout(timer);
      pendingAssignments.clear();
      await subscription.then((s) => s.unlisten()).catch(() => {});
      await queue;
    },
  };
}
