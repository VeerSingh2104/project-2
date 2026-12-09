// Fills the database with a realistic demo: a building-supplies business in
// Noida (Uttar Pradesh, India) with two warehouses, a shop and a construction
// site, plus users, categories, items and a stock history.
//
//   npm run seed:demo            refuses if the catalogue already has items
//   npm run seed:demo -- --reset wipes catalogue, stock and history first
//
// Stock is recorded through the same services the API uses (recordMovement,
// createItem, updateItem, setArchived), so every number on screen comes from
// real ledger entries with history events, and the no-negative-stock rule is
// enforced exactly as it is for users. Consequence: all entries are timestamped
// when the seed runs; the ledger is append-only and never backdated.
import { env } from '../config/env.js';
import { db, sql, closeDb } from '../db/client.js';
import { migrate } from '../db/migrate.js';
import { categories as categoriesTable, items as itemsTable, locations as locationsTable, userLocations, users as usersTable, ROLES } from '../db/schema.js';
import { findUserById, hashPassword } from '../db/users.js';
import { createItem, setArchived, updateItem } from '../services/itemService.js';
import { recordMovement } from '../services/stockService.js';

const RESET = process.argv.includes('--reset');

const USERS = [
  { key: 'meera', email: 'manager@demo.com', name: 'Meera Sharma', role: ROLES.MANAGER, password: 'Manager123!' },
  { key: 'rahul', email: 'staff@demo.com', name: 'Rahul Verma', role: ROLES.STAFF, password: 'Staff123!', at: ['WH-N63', 'SHOP-S18'] },
  { key: 'priya', email: 'priya@demo.com', name: 'Priya Singh', role: ROLES.STAFF, password: 'Staff123!', at: ['SHOP-S18'] },
  { key: 'arjun', email: 'arjun@demo.com', name: 'Arjun Yadav', role: ROLES.STAFF, password: 'Staff123!', at: ['SITE-150', 'WH-GN'] },
];

const LOCATIONS = [
  { code: 'WH-N63', name: 'Noida Central Warehouse', type: 'warehouse', address: 'B-42, Sector 63, Noida, Uttar Pradesh 201301' },
  { code: 'WH-GN', name: 'Greater Noida Depot', type: 'warehouse', address: 'Plot 17, Ecotech-III, Greater Noida, Uttar Pradesh 201306' },
  { code: 'SHOP-S18', name: 'Sector 18 Store', type: 'retail', address: 'Shop 12, Atta Market, Sector 18, Noida, Uttar Pradesh 201301' },
  { code: 'SITE-150', name: 'Sector 150 Residential Site', type: 'site', address: 'Tower B, Sector 150, Noida, Uttar Pradesh 201310' },
];

const CATEGORIES = ['Fasteners', 'Hand Tools', 'Power Tools', 'Paints & Finishes', 'Electrical', 'Plumbing', 'Safety Gear'];

// [sku, name, category, unit, reorderLevel, description]
const ITEMS = [
  ['SCR-8X25', 'Wood screws 8 x 25 mm', 'Fasteners', 'box', 10, 'Countersunk, zinc plated, 200 per box'],
  ['SCR-10X50', 'Wood screws 10 x 50 mm', 'Fasteners', 'box', 8, 'Countersunk, zinc plated, 100 per box'],
  ['BLT-M10', 'Hex bolts M10 x 50 mm', 'Fasteners', 'pack', 6, 'Grade 8.8 with nuts, 25 per pack'],
  ['NL-3IN', 'Wire nails 3 inch (75 mm)', 'Fasteners', 'kg', 15, 'Bright steel, sold loose by weight'],
  ['ANC-8', 'Nylon wall plugs 8 mm', 'Fasteners', 'pack', 12, '100 per pack, for brick and concrete'],
  ['HAM-500', 'Claw hammer 500 g', 'Hand Tools', 'each', 4, 'Forged steel head, fibreglass handle'],
  ['SAW-HK', 'Hacksaw frame 300 mm', 'Hand Tools', 'each', 3, 'Adjustable, includes one blade'],
  ['TAPE-5M', 'Measuring tape 5 m', 'Hand Tools', 'each', 5, 'Metric and inch, magnetic hook'],
  ['SDR-SET', 'Screwdriver set (6 piece)', 'Hand Tools', 'each', 3, 'Flat and Phillips, insulated handles'],
  ['LVL-600', 'Spirit level 600 mm', 'Hand Tools', 'each', 2, 'Aluminium body, three vials'],
  ['DRL-13', 'Impact drill 13 mm, 650 W', 'Power Tools', 'each', 2, 'Hammer action for brick and concrete'],
  ['GRD-100', 'Angle grinder 100 mm, 850 W', 'Power Tools', 'each', 2, 'Side handle and guard included'],
  ['BIT-SET', 'Masonry drill bit set (5 piece)', 'Power Tools', 'each', 4, '6, 8, 10, 12 and 14 mm'],
  ['PNT-WH20', 'Interior emulsion, white, 20 l', 'Paints & Finishes', 'each', 6, 'Smooth matt finish for interior walls'],
  ['PRM-4L', 'Wall primer, 4 l', 'Paints & Finishes', 'each', 5, 'Water based, white'],
  ['PTY-5KG', 'Wall putty, 5 kg', 'Paints & Finishes', 'each', 10, 'White cement based, for smooth walls'],
  ['BRS-4IN', 'Paint brush 4 inch', 'Paints & Finishes', 'each', 10, 'Synthetic bristles'],
  ['WIR-1.5', 'FR copper wire 1.5 sq mm, 90 m coil', 'Electrical', 'each', 10, 'Flame retardant PVC insulated, red'],
  ['MCB-16', 'MCB 16 A, single pole', 'Electrical', 'each', 10, 'C curve, 10 kA'],
  ['SKT-6A', 'Switch and socket 6 A, modular', 'Electrical', 'each', 20, 'White, ISI marked'],
  ['BLB-LED9', 'LED bulb 9 W, B22', 'Electrical', 'pack', 8, 'Cool daylight, 4 per pack'],
  ['CPVC-20', 'CPVC pipe 20 mm (3/4 inch), 3 m', 'Plumbing', 'each', 15, 'SDR 11, for hot and cold water'],
  ['TAP-BIB', 'Bib cock, brass, chrome finish', 'Plumbing', 'each', 4, '15 mm, quarter turn'],
  ['PTFE', 'PTFE thread seal tape', 'Plumbing', 'each', 20, '12 mm x 10 m roll'],
  ['GLV-L', 'Cotton work gloves (large)', 'Safety Gear', 'pair', 15, 'Knitted, PVC dotted grip'],
  ['HLM-WH', 'Safety helmet, ISI marked', 'Safety Gear', 'each', 6, 'White, ratchet adjustment'],
  ['SHO-8', 'Safety shoes, size 8', 'Safety Gear', 'pair', 4, 'Steel toe, oil resistant sole'],
  ['DRL-10', 'Drill machine 10 mm (old model)', 'Power Tools', 'each', 0, 'Replaced by DRL-13'],
];

// Receipts into the warehouses first, then stock is spread out to the store
// and the site. Quantities are chosen so some items end at or below their
// reorder level.
// [sku, kind, qty, location, toLocation | reason, note, recorder]
const MOVEMENTS = [
  ['SCR-8X25', 'receipt', 60, 'WH-N63', null, 'PO-2301', 'meera'],
  ['SCR-8X25', 'transfer', 15, 'WH-N63', 'SHOP-S18', null, 'rahul'],
  ['SCR-8X25', 'issue', 6, 'SHOP-S18', null, 'Counter sales', 'priya'],
  ['SCR-10X50', 'receipt', 12, 'WH-N63', null, 'PO-2301', 'meera'],
  ['SCR-10X50', 'issue', 7, 'WH-N63', null, 'Bulk order, interior contractor', 'rahul'],
  ['BLT-M10', 'receipt', 30, 'WH-GN', null, 'PO-2310', 'arjun'],
  ['BLT-M10', 'transfer', 10, 'WH-GN', 'SITE-150', null, 'arjun'],
  ['NL-3IN', 'receipt', 80, 'WH-N63', null, 'PO-2298', 'meera'],
  ['NL-3IN', 'transfer', 25, 'WH-N63', 'SITE-150', null, 'meera'],
  ['NL-3IN', 'issue', 18, 'SITE-150', null, 'Shuttering, Tower B', 'arjun'],
  ['ANC-8', 'receipt', 40, 'WH-N63', null, 'PO-2298', 'meera'],
  ['ANC-8', 'transfer', 20, 'WH-N63', 'SHOP-S18', null, 'rahul'],
  ['HAM-500', 'receipt', 12, 'WH-N63', null, 'PO-2303', 'meera'],
  ['HAM-500', 'transfer', 6, 'WH-N63', 'SHOP-S18', null, 'rahul'],
  ['HAM-500', 'issue', 3, 'SHOP-S18', null, 'Counter sales', 'priya'],
  ['SAW-HK', 'receipt', 4, 'WH-N63', null, 'PO-2303', 'meera'],
  ['SAW-HK', 'issue', 2, 'WH-N63', null, 'Workshop use', 'rahul'],
  ['TAPE-5M', 'receipt', 20, 'WH-N63', null, 'PO-2303', 'meera'],
  ['TAPE-5M', 'transfer', 10, 'WH-N63', 'SHOP-S18', null, 'rahul'],
  ['SDR-SET', 'receipt', 8, 'SHOP-S18', null, 'Delivered by local dealer, Ghaziabad', 'priya'],
  ['LVL-600', 'receipt', 2, 'WH-N63', null, 'PO-2303', 'meera'],
  ['DRL-13', 'receipt', 6, 'WH-N63', null, 'PO-2309', 'meera'],
  ['DRL-13', 'transfer', 2, 'WH-N63', 'SHOP-S18', null, 'rahul'],
  ['DRL-13', 'transfer', 2, 'WH-N63', 'SITE-150', null, 'meera'],
  ['DRL-13', 'issue', 1, 'SHOP-S18', null, 'Sold', 'priya'],
  ['GRD-100', 'receipt', 3, 'WH-GN', null, 'PO-2310', 'arjun'],
  ['GRD-100', 'adjustment', -1, 'WH-GN', 'Damaged in transit', 'Returned to supplier', 'meera'],
  ['BIT-SET', 'receipt', 10, 'WH-N63', null, 'PO-2309', 'meera'],
  ['PNT-WH20', 'receipt', 24, 'WH-N63', null, 'PO-2306', 'meera'],
  ['PNT-WH20', 'transfer', 8, 'WH-N63', 'SHOP-S18', null, 'rahul'],
  ['PNT-WH20', 'transfer', 10, 'WH-N63', 'SITE-150', null, 'meera'],
  ['PNT-WH20', 'issue', 9, 'SITE-150', null, 'Flats B-101 to B-104', 'arjun'],
  ['PRM-4L', 'receipt', 6, 'SHOP-S18', null, 'Delivered by local dealer, Ghaziabad', 'priya'],
  ['PRM-4L', 'issue', 2, 'SHOP-S18', null, 'Counter sales', 'priya'],
  ['PTY-5KG', 'receipt', 40, 'WH-GN', null, 'PO-2311', 'arjun'],
  ['PTY-5KG', 'transfer', 30, 'WH-GN', 'SITE-150', null, 'arjun'],
  ['PTY-5KG', 'issue', 24, 'SITE-150', null, 'Wall finishing, Tower B 1st floor', 'arjun'],
  ['BRS-4IN', 'receipt', 30, 'WH-N63', null, 'PO-2306', 'meera'],
  ['BRS-4IN', 'transfer', 12, 'WH-N63', 'SHOP-S18', null, 'rahul'],
  ['WIR-1.5', 'receipt', 40, 'WH-GN', null, 'PO-2312', 'arjun'],
  ['WIR-1.5', 'transfer', 20, 'WH-GN', 'SITE-150', null, 'arjun'],
  ['WIR-1.5', 'issue', 14, 'SITE-150', null, 'Concealed wiring, Tower B', 'arjun'],
  ['MCB-16', 'receipt', 40, 'WH-GN', null, 'PO-2312', 'arjun'],
  ['MCB-16', 'transfer', 24, 'WH-GN', 'SITE-150', null, 'arjun'],
  ['MCB-16', 'adjustment', 2, 'WH-GN', 'Stock count: found an extra box', null, 'meera'],
  ['SKT-6A', 'receipt', 100, 'WH-GN', null, 'PO-2312', 'arjun'],
  ['SKT-6A', 'transfer', 60, 'WH-GN', 'SITE-150', null, 'arjun'],
  ['BLB-LED9', 'receipt', 10, 'SHOP-S18', null, 'Delivered by local dealer, Ghaziabad', 'priya'],
  ['BLB-LED9', 'issue', 4, 'SHOP-S18', null, 'Counter sales', 'priya'],
  ['CPVC-20', 'receipt', 60, 'WH-GN', null, 'PO-2314', 'arjun'],
  ['CPVC-20', 'transfer', 40, 'WH-GN', 'SITE-150', null, 'arjun'],
  ['CPVC-20', 'issue', 32, 'SITE-150', null, 'Bathroom plumbing, Tower B', 'arjun'],
  ['TAP-BIB', 'receipt', 12, 'WH-N63', null, 'PO-2314', 'meera'],
  ['GLV-L', 'receipt', 50, 'WH-N63', null, 'PO-2305', 'meera'],
  ['GLV-L', 'transfer', 20, 'WH-N63', 'SITE-150', null, 'meera'],
  ['GLV-L', 'adjustment', -3, 'SITE-150', 'Torn, thrown away', null, 'meera'],
  ['HLM-WH', 'receipt', 10, 'WH-N63', null, 'PO-2305', 'meera'],
  ['HLM-WH', 'transfer', 6, 'WH-N63', 'SITE-150', null, 'meera'],
  ['SHO-8', 'receipt', 4, 'WH-N63', null, 'PO-2305', 'meera'],
  ['SHO-8', 'transfer', 2, 'WH-N63', 'SITE-150', null, 'meera'],
  ['DRL-10', 'receipt', 2, 'WH-N63', null, 'Old stock', 'meera'],
  ['DRL-10', 'issue', 2, 'WH-N63', null, 'Cleared at a discount', 'meera'],
];

// Wipes catalogue, stock and history; real (non-demo) accounts are kept.
//
// The ledger and item history refuse DELETE and TRUNCATE (that is the point),
// so the reset switches those guards off for the length of one transaction.
// Only the tables' owner may do that, which the app's own queries never need.
// If anything fails, the whole reset rolls back, guards included.
async function wipe() {
  const keep = USERS.map((u) => u.email);
  await sql.begin(async (tx) => {
    await tx.unsafe(`SET LOCAL search_path TO "${env.dbSchema}"`);
    const guards = ['stock_movements', 'item_events'];
    for (const t of guards) await tx.unsafe(`ALTER TABLE ${t} DISABLE TRIGGER USER`);
    await tx.unsafe('TRUNCATE stock_movements, item_events, items, categories, locations, user_locations');
    for (const t of guards) await tx.unsafe(`ALTER TABLE ${t} ENABLE TRIGGER USER`);

    // Demo accounts from an older version of this seed.
    const old = await tx`SELECT id FROM users WHERE email LIKE '%@demo.com' AND email <> ALL(${keep})`;
    if (old.length) {
      const ids = old.map((r) => r.id);
      await tx`UPDATE users SET updated_by = NULL WHERE updated_by = ANY(${ids})`;
      await tx`DELETE FROM users WHERE id = ANY(${ids})`;
      console.log(`Removed ${old.length} old demo account(s)`);
    }
  });
}

async function main() {
  await migrate(sql, env.dbSchema);

  const existing = await db.$count(itemsTable);
  if (existing > 0 && !RESET) {
    console.error(`Schema "${env.dbSchema}" already has ${existing} items. Re-run with --reset to wipe the catalogue and stock first:`);
    console.error('  npm run seed:demo -- --reset');
    process.exitCode = 1;
    return;
  }
  if (RESET) {
    console.log(`Resetting catalogue, stock and history in schema "${env.dbSchema}"...`);
    await wipe();
  }

  const locations = {};
  for (const loc of LOCATIONS) [locations[loc.code]] = await db.insert(locationsTable).values(loc).returning();
  console.log(`Locations: ${LOCATIONS.length}`);

  const categories = {};
  for (const name of CATEGORIES) [categories[name]] = await db.insert(categoriesTable).values({ name }).returning();
  console.log(`Categories: ${CATEGORIES.length}`);

  const users = {};
  for (const { key, password, at = [], ...fields } of USERS) {
    const passwordHash = await hashPassword(password);
    const now = new Date();
    const [user] = await db
      .insert(usersTable)
      .values({ ...fields, passwordHash, active: true })
      .onConflictDoUpdate({
        target: usersTable.email,
        set: { name: fields.name, role: fields.role, passwordHash, active: true, passwordChangedAt: now, updatedAt: now },
      })
      .returning({ id: usersTable.id });
    if (at.length) {
      await db.insert(userLocations).values(at.map((code) => ({ userId: user.id, locationId: locations[code].id })));
    }
    // Read back with assignments, the shape the services expect for the actor.
    users[key] = await findUserById(user.id);
  }
  console.log(`Users: ${USERS.length}`);

  const items = {};
  for (const [sku, name, category, unit, reorderLevel, description] of ITEMS) {
    items[sku] = await createItem({ sku, name, description, unit, reorderLevel, category: categories[category].id }, users.meera);
  }
  console.log(`Items: ${ITEMS.length}`);

  for (const [sku, kind, quantity, from, toOrReason, note, by] of MOVEMENTS) {
    const input = { kind, quantity, location: locations[from].id };
    if (kind === 'transfer') input.toLocation = locations[toOrReason].id;
    if (kind === 'adjustment') input.reason = toOrReason;
    if (note) input.note = note;
    await recordMovement(items[sku].id, input, users[by]);
  }
  console.log(`Movements: ${MOVEMENTS.length}`);

  // A few edits and an archive, so item history has something to show.
  await updateItem(items['CPVC-20'].id, { description: 'SDR 11, for hot and cold water, ISI marked' }, users.meera);
  await updateItem(items['LVL-600'].id, { reorderLevel: 3 }, users.meera);
  await updateItem(items['BIT-SET'].id, { name: 'Masonry drill bit set (5 piece, carbide tip)', reorderLevel: 5 }, users.meera);
  await setArchived(items['DRL-10'].id, true, users.meera);
  console.log('History: 3 edits, 1 archived item');

  console.log('\nSign in with:');
  for (const u of USERS) console.log(`  ${u.role.padEnd(8)} ${u.email.padEnd(18)} ${u.password}  (${u.name})`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(closeDb);
