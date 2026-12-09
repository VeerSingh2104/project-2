// Goal 7: bulk import of items and receipts with a per-row report (valid
// rows go in, bad rows are named with the reason), and the stock position
// exported as CSV.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, api, resetDb, closeDb } from './helpers.js';
import { parseCsv, toCsv } from '../src/utils/csv.js';

let ctx, M, S, tools, paint, wh, shop;

before(async () => {
  ctx = await resetDb();
  M = api(ctx.managerToken);
  S = api(ctx.staffToken);
  [tools, paint] = await Promise.all([
    M.post('/api/categories').send({ name: 'Tools' }),
    M.post('/api/categories').send({ name: 'Paint' }),
  ]).then((rs) => rs.map((r) => r.body.category));
  [wh, shop] = await Promise.all([
    M.post('/api/locations').send({ code: 'WH1', name: 'Warehouse', type: 'warehouse' }),
    M.post('/api/locations').send({ code: 'SH1', name: 'Shop', type: 'retail' }),
  ]).then((rs) => rs.map((r) => r.body.location));
  await M.put(`/api/users/${ctx.staff.id}/locations`).send({ locationIds: [wh.id] });
});
after(closeDb);

const upload = (who, path, csv) => who.post(path).set('Content-Type', 'text/csv').send(csv);
const byLine = (report) => Object.fromEntries(report.rows.map((r) => [r.line, r]));
const reasons = (row) => row.errors.map((e) => e.message).join(' | ');

async function makeItem(sku, extra = {}) {
  const res = await M.post('/api/items').send({ sku, name: `Item ${sku}`, unit: 'each', reorderLevel: 5, category: tools.id, ...extra });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.item;
}

describe('the CSV reader and writer', () => {
  test('reads quotes, commas and line breaks in cells, and numbers records by their first line', () => {
    const records = parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n\r\n"two\nlines",z\nlast,');
    assert.deepEqual(records, [
      { line: 1, values: ['a', 'b'] },
      { line: 2, values: ['x, y', 'say "hi"'] },
      { line: 4, values: ['two\nlines', 'z'] },
      { line: 6, values: ['last', ''] },
    ]);
    assert.throws(() => parseCsv('a,b\n"open,1\n'), /Unclosed quote.*line 2/);
  });

  test('writes cells a spreadsheet would run as formulas as plain text', () => {
    assert.equal(toCsv([['=SUM(A1)', '+1', '@x', 'a,b', -3, 'ok']]), `'=SUM(A1),'+1,'@x,"a,b",-3,ok\r\n`);
  });
});

describe('importing items', () => {
  test('imports every valid row and names each bad row with its reasons', async () => {
    await makeItem('EXIST-1');
    const csv = [
      'SKU,Name,Description,Unit,Reorder level,Category',
      'hm-01,Claw hammer,"16 oz, fibreglass handle",each,5,tools', // 2: ok (SKU upper-cased, category any case)
      'BAD SKU,Spanner,,each,2,Tools', // 3: SKU has a space
      'WR-01,,,each,2,Tools', // 4: no name
      'WR-02,Wrench,,crate,-1,Tools', // 5: bad unit AND bad reorder level
      'BR-01,Brush,,each,3,Garden', // 6: no such category
      'HM-01,Hammer again,,each,1,Tools', // 7: same SKU as line 2
      'EXIST-1,Old item,,each,1,Tools', // 8: already exists
      'PT-01,White emulsion,"Matt finish,',
      'interior walls",l,4,Paint', // 9-10: a quoted line break; record starts on 9
    ].join('\n');

    const res = await upload(M, '/api/import/items', csv);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.total, 8);
    assert.equal(res.body.imported, 2);
    assert.equal(res.body.failed, 6);

    const rows = byLine(res.body);
    assert.equal(rows[2].status, 'imported');
    assert.equal(rows[2].sku, 'HM-01');
    assert.equal(rows[9].status, 'imported');
    assert.match(reasons(rows[3]), /SKU must be/);
    assert.equal(rows[4].errors[0].field, 'name');
    assert.deepEqual(rows[5].errors.map((e) => e.field).sort(), ['reorderLevel', 'unit']);
    assert.match(reasons(rows[6]), /No category named "Garden"/);
    assert.match(reasons(rows[7]), /Same SKU as line 2/);
    assert.match(reasons(rows[8]), /already exists/);

    const hammer = await M.get(`/api/items/${rows[2].itemId}`);
    assert.equal(hammer.body.item.description, '16 oz, fibreglass handle');
    assert.equal(hammer.body.item.category.id, tools.id);
    const brush = await M.get(`/api/items/${rows[9].itemId}`);
    assert.equal(brush.body.item.description, 'Matt finish,\ninterior walls');
    assert.equal(brush.body.item.unit, 'l');

    // Same history as an item made by hand: a "created" entry, by the importer.
    const timeline = await M.get(`/api/items/${rows[2].itemId}/timeline`);
    assert.equal(timeline.body.events[0].type, 'created');
    assert.equal(timeline.body.events[0].actor.id, ctx.manager.id);
  });

  test('staff cannot import items', async () => {
    const res = await upload(S, '/api/import/items', 'sku,name,unit,reorder_level,category\nST-1,X,each,1,Tools\n');
    assert.equal(res.status, 403);
  });

  test('refuses a file it cannot read at all, and imports nothing from it', async () => {
    const cases = [
      ['', /empty/],
      ['sku,name,unit,category\nX-1,X,each,Tools\n', /header row/],
      ['sku,name,unit,reorder_level,category,colour\nX-1,X,each,1,Tools,red\n', /header row/],
      ['sku,name,unit,reorder_level,category\n', /no data rows/],
      ['sku,name,unit,reorder_level,category\n"X-1,X,each,1,Tools\n', /Unclosed quote/],
    ];
    for (const [csv, message] of cases) {
      const res = await upload(M, '/api/import/items', csv);
      assert.equal(res.status, 400, csv);
      assert.match(res.body.error, message);
    }
    const missing = await upload(M, '/api/import/items', 'sku,name,unit,category\nX-1,X,each,Tools\n');
    assert.deepEqual(missing.body.details, [{ field: 'reorderlevel', message: 'Missing column' }]);

    const json = await M.post('/api/import/items').send({ csv: 'sku\n' });
    assert.equal(json.status, 400);
    assert.match(json.body.error, /Content-Type: text\/csv/);

    const many = ['sku,name,unit,reorder_level,category', ...Array.from({ length: 5001 }, (_, i) => `M-${i},X,each,1,Tools`)].join('\n');
    const tooMany = await upload(M, '/api/import/items', many);
    assert.equal(tooMany.status, 400);
    assert.match(tooMany.body.error, /limit is 5000/);

    const list = await M.get('/api/items?q=X-1');
    assert.equal(list.body.total, 0);
  });
});

describe('importing receipts', () => {
  let nails, screws, old;

  before(async () => {
    [nails, screws, old] = await Promise.all([makeItem('NAIL-1'), makeItem('SCRW-1'), makeItem('OLD-1')]);
    await M.post(`/api/items/${old.id}/archive`);
  });

  test('records a receipt per valid row and names each bad row', async () => {
    const csv = [
      'sku,location,quantity,note',
      'NAIL-1,WH1,10,PO 4411', // 2: ok
      'nail-1,sh1,5,', // 3: ok (SKU and code any case)
      'SCRW-1,WH1,3', // 4: ok, note column left off the row... still 3 cells
      'NOPE-1,WH1,4,', // 5: no such item
      'SCRW-1,XX9,4,', // 6: no such location
      'SCRW-1,WH1,0,', // 7: zero
      'SCRW-1,WH1,2.5,', // 8: not whole
      'OLD-1,WH1,4,', // 9: archived
      'SCRW-1,WH1,4,a,b', // 10: too many cells
    ].join('\r\n');

    const res = await upload(M, '/api/import/receipts', csv);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.imported, 3);
    assert.equal(res.body.failed, 6);
    const rows = byLine(res.body);
    assert.deepEqual([2, 3, 4].map((l) => rows[l].status), ['imported', 'imported', 'imported']);
    assert.match(reasons(rows[5]), /No item with this SKU/);
    assert.match(reasons(rows[6]), /No location with code "XX9"/);
    assert.match(reasons(rows[7]), /more than 0/);
    assert.match(reasons(rows[8]), /whole number/);
    assert.match(reasons(rows[9]), /archived/);
    assert.match(reasons(rows[10]), /More cells than columns/);

    const stock = await M.get(`/api/items/${nails.id}/stock`);
    assert.equal(stock.body.total, 15);
    const history = await M.get(`/api/items/${nails.id}/movements`);
    const first = history.body.movements[0];
    assert.equal(first.kind, 'receipt');
    assert.equal(first.quantity, 10);
    assert.equal(first.note, 'PO 4411');
    assert.equal(first.recordedBy.id, ctx.manager.id);
    assert.equal((await M.get(`/api/items/${screws.id}/stock`)).body.total, 3);
  });

  test('staff import receipts only at the locations they are assigned to', async () => {
    const res = await upload(S, '/api/import/receipts', 'sku,location,quantity\nSCRW-1,WH1,2\nSCRW-1,SH1,2\n');
    assert.equal(res.status, 200);
    const rows = byLine(res.body);
    assert.equal(rows[2].status, 'imported');
    assert.match(reasons(rows[3]), /not assigned to SH1/);
    assert.equal((await M.get(`/api/items/${screws.id}/stock`)).body.total, 5);
  });

  test('a receipt that lifts stock above the reorder level re-arms a dismissed alert', async () => {
    const item = await makeItem('LOW-1', { reorderLevel: 10 });
    assert.equal((await M.post(`/api/alerts/${item.id}/dismiss`)).status, 200);
    const dismissed = async () => (await M.get('/api/alerts?status=dismissed')).body.alerts.some((a) => a.item.id === item.id);
    assert.equal(await dismissed(), true);

    // 4 + 6 = 10: at the level, still low, dismissal stays.
    await upload(M, '/api/import/receipts', 'sku,location,quantity\nLOW-1,WH1,4\nLOW-1,WH1,6\n');
    assert.equal(await dismissed(), true);
    // 11: above the level, so the dismissal is cleared.
    await upload(M, '/api/import/receipts', 'sku,location,quantity\nLOW-1,WH1,1\n');
    assert.equal(await dismissed(), false);
  });
});

describe('exporting the stock position', () => {
  test('one row per item per location with stock; items with none still listed; formulas neutralised', async () => {
    const tricky = await makeItem('TRICK-1', { name: '=HYPERLINK("x")', category: paint.id });
    const ghost = await makeItem('GHOST-1');
    await M.post(`/api/items/${ghost.id}/archive`); // archived, no stock: left out

    const res = await S.get('/api/export/stock');
    assert.equal(res.status, 200);
    assert.match(res.headers['content-type'], /^text\/csv/);
    assert.match(res.headers['content-disposition'], /attachment; filename="?stock-position-\d{4}-\d{2}-\d{2}\.csv"?/);
    assert.equal(res.text.charCodeAt(0), 0xfeff);

    const [header, ...records] = parseCsv(res.text).map((r) => r.values);
    assert.deepEqual(header, ['sku', 'name', 'category', 'unit', 'location_code', 'location_name', 'on_hand', 'archived']);
    const rows = records.map(([sku, name, category, unit, code, locName, qty, archived]) => ({ sku, name, category, unit, code, locName, qty, archived }));
    const of = (sku) => rows.filter((r) => r.sku === sku);

    assert.deepEqual(of('NAIL-1').map((r) => [r.code, r.locName, r.qty]), [
      ['SH1', 'Shop', '5'],
      ['WH1', 'Warehouse', '10'],
    ]);
    assert.deepEqual(of('TRICK-1').map((r) => [r.name, r.category, r.code, r.qty]), [[`'=HYPERLINK("x")`, 'Paint', '', '0']]);
    assert.equal(of('GHOST-1').length, 0);
    assert.equal(of('OLD-1').length, 0);
    assert.ok(tricky.id);
    // Sorted by SKU, so the file diffs cleanly between days.
    const skus = rows.map((r) => r.sku);
    assert.deepEqual(skus, [...skus].sort());
  });

  test('an archived item still holding stock is exported, marked archived', async () => {
    const item = await makeItem('KEEP-1');
    await M.post(`/api/items/${item.id}/movements`).send({ kind: 'receipt', quantity: 2, location: wh.id });
    await M.post(`/api/items/${item.id}/archive`);
    const res = await M.get('/api/export/stock');
    const row = parseCsv(res.text).find((r) => r.values[0] === 'KEEP-1');
    assert.deepEqual(row.values.slice(4), ['WH1', 'Warehouse', '2', 'yes']);
  });

  test('needs a signed-in user', async () => {
    assert.equal((await request(app).get('/api/export/stock')).status, 401);
    assert.equal((await request(app).post('/api/import/receipts').set('Content-Type', 'text/csv').send('sku\n')).status, 401);
  });
});
