// Drizzle's view of the tables created by migrations/*.sql. The SQL files are
// the source of truth (constraints, triggers, the stock_effects view); this
// file only has to match them so queries are built from real column names.
// Every table is qualified with the configured schema (env.dbSchema).
import { bigint, boolean, integer, jsonb, primaryKey, pgSchema, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { env } from '../config/env.js';

export const appSchema = pgSchema(env.dbSchema);

const ts = (name) => timestamp(name, { withTimezone: true, mode: 'date' });

export const ROLES = Object.freeze({ MANAGER: 'manager', STAFF: 'staff' });
export const LOCATION_TYPES = ['warehouse', 'retail', 'site'];
export const UNITS = ['each', 'box', 'pack', 'pair', 'kg', 'g', 'l', 'ml', 'm'];
export const MOVEMENT_KINDS = Object.freeze({
  RECEIPT: 'receipt',
  ISSUE: 'issue',
  TRANSFER: 'transfer',
  ADJUSTMENT: 'adjustment',
});
export const ITEM_EVENT_TYPES = ['created', 'updated', 'archived', 'restored', 'note'];

export const userRole = appSchema.enum('user_role', Object.values(ROLES));
export const locationType = appSchema.enum('location_type', LOCATION_TYPES);
export const itemUnit = appSchema.enum('item_unit', UNITS);
export const movementKind = appSchema.enum('movement_kind', Object.values(MOVEMENT_KINDS));
export const itemEventType = appSchema.enum('item_event_type', ITEM_EVENT_TYPES);

export const users = appSchema.table('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  role: userRole('role').notNull(),
  active: boolean('active').notNull().default(true),
  passwordChangedAt: ts('password_changed_at'),
  updatedBy: uuid('updated_by'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const categories = appSchema.table('categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  updatedBy: uuid('updated_by'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const locations = appSchema.table('locations', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: text('code').notNull(),
  name: text('name').notNull(),
  type: locationType('type').notNull(),
  address: text('address').notNull().default(''),
  updatedBy: uuid('updated_by'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const userLocations = appSchema.table(
  'user_locations',
  {
    userId: uuid('user_id').notNull(),
    locationId: uuid('location_id').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.locationId] })]
);

export const items = appSchema.table('items', {
  id: uuid('id').primaryKey().defaultRandom(),
  sku: text('sku').notNull(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  unit: itemUnit('unit').notNull(),
  reorderLevel: integer('reorder_level').notNull(),
  categoryId: uuid('category_id').notNull(),
  archived: boolean('archived').notNull().default(false),
  archivedAt: ts('archived_at'),
  createdBy: uuid('created_by').notNull(),
  lowStockDismissedBy: uuid('low_stock_dismissed_by'),
  lowStockDismissedAt: ts('low_stock_dismissed_at'),
  createdAt: ts('created_at').notNull().defaultNow(),
  updatedAt: ts('updated_at').notNull().defaultNow(),
});

export const stockMovements = appSchema.table('stock_movements', {
  id: uuid('id').primaryKey().defaultRandom(),
  seq: bigint('seq', { mode: 'number' }).notNull(),
  itemId: uuid('item_id').notNull(),
  kind: movementKind('kind').notNull(),
  quantity: integer('quantity').notNull(),
  locationId: uuid('location_id').notNull(),
  toLocationId: uuid('to_location_id'),
  reason: text('reason'),
  note: text('note'),
  recordedBy: uuid('recorded_by').notNull(),
  createdAt: ts('created_at').notNull().defaultNow(),
});

// Read-only: one row per (movement, location touched) with its signed delta.
export const stockEffects = appSchema
  .view('stock_effects', {
    movementId: uuid('movement_id').notNull(),
    seq: bigint('seq', { mode: 'number' }).notNull(),
    itemId: uuid('item_id').notNull(),
    locationId: uuid('location_id').notNull(),
    delta: integer('delta').notNull(),
    kind: movementKind('kind').notNull(),
    createdAt: ts('created_at').notNull(),
  })
  .existing();

export const itemEvents = appSchema.table('item_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  seq: bigint('seq', { mode: 'number' }).notNull(),
  itemId: uuid('item_id').notNull(),
  type: itemEventType('type').notNull(),
  changes: jsonb('changes'),
  note: text('note'),
  actorId: uuid('actor_id').notNull(),
  at: ts('at').notNull(),
});
