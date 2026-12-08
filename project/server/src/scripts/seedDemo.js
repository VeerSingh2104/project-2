// Fills the database with a realistic demo: users, locations, categories,
// items and a stock history.
//
//   npm run seed:demo            refuses if the catalogue already has items
//   npm run seed:demo -- --reset wipes catalogue, stock and history first
//
// Stock is recorded through the same services the API uses (recordMovement,
// createItem, updateItem, setArchived), so every number on screen comes from
// real ledger entries with history events, and the no-negative-stock rule is
// enforced exactly as it is for users. Consequence: all entries are timestamped
// when the seed runs; the ledger is append-only and never backdated.
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { connectDb, disconnectDb } from '../db.js';
import { User, ROLES } from '../models/User.js';
import { Location } from '../models/Location.js';
import { Category } from '../models/Category.js';
import { Item } from '../models/Item.js';
import { createItem, setArchived, updateItem } from '../services/itemService.js';
import { recordMovement } from '../services/stockService.js';

const RESET = process.argv.includes('--reset');

const USERS = [
  { key: 'maya', email: 'manager@demo.com', name: 'Maya Manager', role: ROLES.MANAGER, password: 'Manager123!' },
  { key: 'sam', email: 'staff@demo.com', name: 'Sam Staff', role: ROLES.STAFF, password: 'Staff123!', at: ['WH-MAIN', 'SHOP-1'] },
  { key: 'priya', email: 'priya@demo.com', name: 'Priya Shah', role: ROLES.STAFF, password: 'Staff123!', at: ['SHOP-1'] },
  { key: 'leo', email: 'leo@demo.com', name: 'Leo Fernandes', role: ROLES.STAFF, password: 'Staff123!', at: ['SITE-1', 'WH-EAST'] },
];

const LOCATIONS = [
  { code: 'WH-MAIN', name: 'Main Warehouse', type: 'warehouse', address: 'Unit 4, Industrial Estate Road' },
  { code: 'WH-EAST', name: 'East Depot', type: 'warehouse', address: '12 Harbour Lane' },
  { code: 'SHOP-1', name: 'City Shop', type: 'retail', address: '88 High Street' },
  { code: 'SITE-1', name: 'Riverside Site', type: 'site', address: 'Riverside housing project, Block C' },
];

const CATEGORIES = ['Fasteners', 'Hand Tools', 'Power Tools', 'Paint & Finishes', 'Electrical', 'Plumbing', 'Safety Gear'];

// [sku, name, category, unit, reorderLevel, description]
const ITEMS = [
  ['SCR-4X40', 'Wood screws 4 x 40 mm', 'Fasteners', 'box', 10, 'Countersunk, zinc plated, 200 per box'],
  ['SCR-5X60', 'Wood screws 5 x 60 mm', 'Fasteners', 'box', 8, 'Countersunk, zinc plated, 100 per box'],
  ['BLT-M10', 'Hex bolts M10 x 50', 'Fasteners', 'pack', 6, 'Grade 8.8, 25 per pack'],
  ['NL-75', 'Round wire nails 75 mm', 'Fasteners', 'kg', 15, 'Bright steel, sold by weight'],
  ['ANC-8', 'Wall plugs 8 mm', 'Fasteners', 'pack', 12, 'Nylon, 100 per pack'],
  ['HAM-16', 'Claw hammer 16 oz', 'Hand Tools', 'each', 4, 'Fibreglass handle'],
  ['SAW-HK', 'Hacksaw 300 mm', 'Hand Tools', 'each', 3, 'Includes one 24 TPI blade'],
  ['TAPE-5M', 'Tape measure 5 m', 'Hand Tools', 'each', 5, 'Metric and imperial, magnetic tip'],
  ['SDR-SET', 'Screwdriver set (6 piece)', 'Hand Tools', 'each', 3, 'Slotted and Phillips'],
  ['LVL-600', 'Spirit level 600 mm', 'Hand Tools', 'each', 2, 'Three vials, aluminium body'],
  ['DRL-18V', 'Cordless drill 18 V', 'Power Tools', 'each', 2, 'Two batteries and charger included'],
  ['GRD-115', 'Angle grinder 115 mm', 'Power Tools', 'each', 2, '750 W'],
  ['BIT-SET', 'Drill bit set (19 piece)', 'Power Tools', 'each', 4, 'HSS, 1 to 10 mm'],
  ['PNT-WH5', 'White emulsion paint 5 l', 'Paint & Finishes', 'each', 6, 'Matt finish, interior walls'],
  ['PRM-1L', 'Wood primer 1 l', 'Paint & Finishes', 'each', 5, 'Quick drying, white'],
  ['BRS-50', 'Paint brush 50 mm', 'Paint & Finishes', 'each', 10, 'Synthetic bristles'],
  ['CBL-2.5', 'Twin and earth cable 2.5 mm²', 'Electrical', 'm', 100, 'For ring circuits, sold by the metre'],
  ['SKT-DBL', 'Double socket, switched', 'Electrical', 'each', 10, 'White, 13 A'],
  ['BLB-LED9', 'LED bulb 9 W E27', 'Electrical', 'pack', 8, 'Warm white, 4 per pack'],
  ['PPE-15', 'Copper pipe 15 mm x 3 m', 'Plumbing', 'each', 10, 'Table X'],
  ['TAP-BSN', 'Basin mixer tap', 'Plumbing', 'each', 2, 'Chrome, ceramic cartridge'],
  ['PTFE', 'PTFE thread tape', 'Plumbing', 'each', 20, '12 mm x 12 m roll'],
  ['GLV-L', 'Work gloves (large)', 'Safety Gear', 'pair', 15, 'Nitrile coated'],
  ['HLM-WH', 'Safety helmet', 'Safety Gear', 'each', 6, 'White, adjustable ratchet'],
  ['GOG-CL', 'Safety goggles', 'Safety Gear', 'each', 8, 'Clear, anti-fog'],
  ['DRL-12V', 'Cordless drill 12 V (old model)', 'Power Tools', 'each', 0, 'Replaced by DRL-18V'],
];

// Receipt into the main warehouse first, then spread stock out. Quantities
// are chosen so some items end at or below their reorder level.
// [sku, kind, qty, location, toLocation | reason, note, recorder]
const MOVEMENTS = [
  ['SCR-4X40', 'receipt', 60, 'WH-MAIN', null, 'PO-1042', 'maya'],
  ['SCR-4X40', 'transfer', 15, 'WH-MAIN', 'SHOP-1', null, 'sam'],
  ['SCR-4X40', 'issue', 6, 'SHOP-1', null, 'Counter sales', 'priya'],
  ['SCR-5X60', 'receipt', 12, 'WH-MAIN', null, 'PO-1042', 'maya'],
  ['SCR-5X60', 'issue', 7, 'WH-MAIN', null, 'Riverside order', 'sam'],
  ['BLT-M10', 'receipt', 30, 'WH-EAST', null, 'PO-1051', 'leo'],
  ['BLT-M10', 'transfer', 10, 'WH-EAST', 'SITE-1', null, 'leo'],
  ['NL-75', 'receipt', 80, 'WH-MAIN', null, 'PO-1039', 'maya'],
  ['NL-75', 'transfer', 25, 'WH-MAIN', 'SITE-1', null, 'maya'],
  ['NL-75', 'issue', 18, 'SITE-1', null, 'Roof battens, Block C', 'leo'],
  ['ANC-8', 'receipt', 40, 'WH-MAIN', null, 'PO-1039', 'maya'],
  ['ANC-8', 'transfer', 20, 'WH-MAIN', 'SHOP-1', null, 'sam'],
  ['HAM-16', 'receipt', 12, 'WH-MAIN', null, 'PO-1044', 'maya'],
  ['HAM-16', 'transfer', 6, 'WH-MAIN', 'SHOP-1', null, 'sam'],
  ['HAM-16', 'issue', 3, 'SHOP-1', null, 'Counter sales', 'priya'],
  ['SAW-HK', 'receipt', 4, 'WH-MAIN', null, 'PO-1044', 'maya'],
  ['SAW-HK', 'issue', 2, 'WH-MAIN', null, 'Workshop', 'sam'],
  ['TAPE-5M', 'receipt', 20, 'WH-MAIN', null, 'PO-1044', 'maya'],
  ['TAPE-5M', 'transfer', 10, 'WH-MAIN', 'SHOP-1', null, 'sam'],
  ['SDR-SET', 'receipt', 8, 'SHOP-1', null, 'Supplier drop-off', 'priya'],
  ['LVL-600', 'receipt', 2, 'WH-MAIN', null, 'PO-1044', 'maya'],
  ['DRL-18V', 'receipt', 6, 'WH-MAIN', null, 'PO-1050', 'maya'],
  ['DRL-18V', 'transfer', 2, 'WH-MAIN', 'SHOP-1', null, 'sam'],
  ['DRL-18V', 'transfer', 2, 'WH-MAIN', 'SITE-1', null, 'maya'],
  ['DRL-18V', 'issue', 1, 'SHOP-1', null, 'Sold', 'priya'],
  ['GRD-115', 'receipt', 3, 'WH-EAST', null, 'PO-1051', 'leo'],
  ['GRD-115', 'adjustment', -1, 'WH-EAST', 'Damaged in transit', 'Returned to supplier', 'maya'],
  ['BIT-SET', 'receipt', 10, 'WH-MAIN', null, 'PO-1050', 'maya'],
  ['PNT-WH5', 'receipt', 24, 'WH-MAIN', null, 'PO-1047', 'maya'],
  ['PNT-WH5', 'transfer', 8, 'WH-MAIN', 'SHOP-1', null, 'sam'],
  ['PNT-WH5', 'transfer', 10, 'WH-MAIN', 'SITE-1', null, 'maya'],
  ['PNT-WH5', 'issue', 9, 'SITE-1', null, 'Flats 1-4 interiors', 'leo'],
  ['PRM-1L', 'receipt', 6, 'SHOP-1', null, 'Supplier drop-off', 'priya'],
  ['PRM-1L', 'issue', 2, 'SHOP-1', null, 'Counter sales', 'priya'],
  ['BRS-50', 'receipt', 30, 'WH-MAIN', null, 'PO-1047', 'maya'],
  ['BRS-50', 'transfer', 12, 'WH-MAIN', 'SHOP-1', null, 'sam'],
  ['CBL-2.5', 'receipt', 500, 'WH-EAST', null, 'PO-1053, two 250 m drums', 'leo'],
  ['CBL-2.5', 'transfer', 200, 'WH-EAST', 'SITE-1', null, 'leo'],
  ['CBL-2.5', 'issue', 140, 'SITE-1', null, 'First fix, Block C', 'leo'],
  ['SKT-DBL', 'receipt', 40, 'WH-EAST', null, 'PO-1053', 'leo'],
  ['SKT-DBL', 'transfer', 24, 'WH-EAST', 'SITE-1', null, 'leo'],
  ['SKT-DBL', 'adjustment', 2, 'WH-EAST', 'Recount: found a spare box', null, 'maya'],
  ['BLB-LED9', 'receipt', 10, 'SHOP-1', null, 'Supplier drop-off', 'priya'],
  ['BLB-LED9', 'issue', 4, 'SHOP-1', null, 'Counter sales', 'priya'],
  ['PPE-15', 'receipt', 30, 'WH-EAST', null, 'PO-1055', 'leo'],
  ['PPE-15', 'transfer', 18, 'WH-EAST', 'SITE-1', null, 'leo'],
  ['PPE-15', 'issue', 14, 'SITE-1', null, 'Bathrooms, Block C', 'leo'],
  ['TAP-BSN', 'receipt', 5, 'WH-MAIN', null, 'PO-1055', 'maya'],
  ['GLV-L', 'receipt', 50, 'WH-MAIN', null, 'PO-1046', 'maya'],
  ['GLV-L', 'transfer', 20, 'WH-MAIN', 'SITE-1', null, 'maya'],
  ['GLV-L', 'adjustment', -3, 'SITE-1', 'Worn out, binned', null, 'maya'],
  ['HLM-WH', 'receipt', 10, 'WH-MAIN', null, 'PO-1046', 'maya'],
  ['HLM-WH', 'transfer', 6, 'WH-MAIN', 'SITE-1', null, 'maya'],
  ['GOG-CL', 'receipt', 6, 'WH-MAIN', null, 'PO-1046', 'maya'],
  ['DRL-12V', 'receipt', 2, 'WH-MAIN', null, 'Old stock', 'maya'],
  ['DRL-12V', 'issue', 2, 'WH-MAIN', null, 'Cleared out at discount', 'maya'],
];

async function wipe() {
  // The ledger and item history are append-only through Mongoose (that is the
  // point), so the reset goes through the native driver, deliberately.
  const db = mongoose.connection.db;
  for (const name of ['stockmovements', 'itemevents', 'items', 'categories', 'locations']) {
    await db.collection(name).deleteMany({});
  }
}

async function main() {
  await connectDb(env.mongoUri);
  const dbName = mongoose.connection.db.databaseName;

  const existing = await Item.countDocuments();
  if (existing > 0 && !RESET) {
    console.error(`"${dbName}" already has ${existing} items. Re-run with --reset to wipe the catalogue and stock first:`);
    console.error('  npm run seed:demo -- --reset');
    await disconnectDb();
    process.exit(1);
  }
  if (RESET) {
    console.log(`Resetting catalogue, stock and history in "${dbName}"...`);
    await wipe();
  }

  const locations = {};
  for (const loc of LOCATIONS) locations[loc.code] = await Location.create(loc);
  console.log(`Locations: ${LOCATIONS.length}`);

  const categories = {};
  for (const name of CATEGORIES) categories[name] = await Category.create({ name });
  console.log(`Categories: ${CATEGORIES.length}`);

  const users = {};
  for (const { key, password, at = [], ...fields } of USERS) {
    const passwordHash = await User.hashPassword(password);
    users[key] = await User.findOneAndUpdate(
      { email: fields.email },
      { ...fields, passwordHash, active: true, assignedLocations: at.map((code) => locations[code]._id) },
      { upsert: true, runValidators: true, returnDocument: 'after' }
    );
  }
  console.log(`Users: ${USERS.length}`);

  const items = {};
  for (const [sku, name, category, unit, reorderLevel, description] of ITEMS) {
    items[sku] = await createItem(
      { sku, name, description, unit, reorderLevel, category: categories[category]._id.toString() },
      users.maya
    );
  }
  console.log(`Items: ${ITEMS.length}`);

  for (const [sku, kind, quantity, from, toOrReason, note, by] of MOVEMENTS) {
    const input = { kind, quantity, location: locations[from]._id.toString() };
    if (kind === 'transfer') input.toLocation = locations[toOrReason]._id.toString();
    if (kind === 'adjustment') input.reason = toOrReason;
    if (note) input.note = note;
    await recordMovement(items[sku]._id, input, users[by]);
  }
  console.log(`Movements: ${MOVEMENTS.length}`);

  // A few edits and an archive, so item history has something to show.
  await updateItem(items['PPE-15']._id, { description: 'Table X, half-hard' }, users.maya);
  await updateItem(items['LVL-600']._id, { reorderLevel: 3 }, users.maya);
  await updateItem(items['BIT-SET']._id, { name: 'Drill bit set (19 piece, HSS)', reorderLevel: 5 }, users.maya);
  await setArchived(items['DRL-12V']._id, true, users.maya);
  console.log('History: 3 edits, 1 archived item');

  console.log('\nSign in with:');
  for (const u of USERS) console.log(`  ${u.role.padEnd(8)} ${u.email.padEnd(18)} ${u.password}`);
  await disconnectDb();
}

main().catch(async (err) => {
  console.error(err);
  await disconnectDb().catch(() => {});
  process.exit(1);
});
