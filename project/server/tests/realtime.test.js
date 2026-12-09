// Realtime: database changes reach connected clients as events, with the
// right audience, the right wording, and the same auth rules as the API.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import request from 'supertest';
import { io as connect } from 'socket.io-client';
import { app, api, resetDb, closeDb } from './helpers.js';
import { attachRealtime } from '../src/realtime/socket.js';
import { startChangeFeed } from '../src/realtime/changeFeed.js';

let ctx, M, url, httpServer, io, feed;
const sockets = [];

before(async () => {
  // Reset first, so the feed only hears changes made by these tests.
  ctx = await resetDb();
  M = api(ctx.managerToken);
  httpServer = createServer(app);
  io = attachRealtime(httpServer);
  feed = startChangeFeed(io);
  await feed.ready();
  await new Promise((r) => httpServer.listen(0, r));
  url = `http://localhost:${httpServer.address().port}`;
});

after(async () => {
  sockets.forEach((s) => s.disconnect());
  await feed.close();
  io.close();
  await closeDb();
});

function open(token) {
  const socket = connect(url, { auth: { token }, transports: ['websocket'], reconnection: false });
  sockets.push(socket);
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

// How long to wait for an event. The clock starts before the API requests
// that cause it, each several round trips to a remote database, so allow
// for a slow or far-away one. A passing run never waits this long.
const WAIT_MS = 30_000;

// Resolves with the first event matching `match`, or rejects after `ms`.
function next(socket, match, ms = WAIT_MS) {
  const promise = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('change', onChange);
      reject(new Error('timed out waiting for a change event'));
    }, ms);
    function onChange(e) {
      if (!match(e)) return;
      clearTimeout(timer);
      socket.off('change', onChange);
      resolve(e);
    }
    socket.on('change', onChange);
  });
  // A timeout before the test reaches its `await` is still reported there,
  // as that test's failure, not as a stray unhandled rejection.
  promise.catch(() => {});
  return promise;
}

// Resolves true if no matching event arrives within `ms`.
const nothing = (socket, match, ms = 700) =>
  next(socket, match, ms).then(
    () => false,
    () => true
  );

describe('connection', () => {
  test('refuses a missing or invalid token', async () => {
    await assert.rejects(open(undefined), /Not signed in/);
    await assert.rejects(open('not-a-token'), /Session expired or invalid/);
  });

  test('accepts a valid token', async () => {
    const s = await open(ctx.staffToken);
    assert.equal(s.connected, true);
  });
});

describe('events', () => {
  let staff, manager, cat, wh, item;

  before(async () => {
    staff = await open(ctx.staffToken);
    manager = await open(ctx.managerToken);
    cat = (await M.post('/api/categories').send({ name: 'Paints' })).body.category;
    wh = (await M.post('/api/locations').send({ code: 'WH', name: 'Warehouse', type: 'warehouse' })).body.location;
    item = (await M.post('/api/items').send({ sku: 'PNT-1', name: 'Emulsion', unit: 'each', reorderLevel: 5, category: cat.id }))
      .body.item;
  });

  test('a movement reaches everyone, worded, with who did it', async () => {
    const got = next(staff, (e) => e.collection === 'stockmovements');
    await M.post(`/api/items/${item.id}/movements`).send({ kind: 'receipt', quantity: 8, location: wh.id });
    const e = await got;
    assert.equal(e.itemId, item.id);
    assert.equal(e.actorId, ctx.manager.id);
    assert.equal(e.notifications[0].title, 'Stock received');
    assert.match(e.notifications[0].body, /\+8 each of Emulsion \(PNT-1\) at WH · Manager/);
    assert.equal(e.notifications[0].link, `/items/${item.id}`);
  });

  test('a movement that takes stock to the reorder level raises a low-stock alert', async () => {
    const got = next(staff, (e) => e.collection === 'stockmovements');
    await M.post(`/api/items/${item.id}/movements`).send({ kind: 'issue', quantity: 4, location: wh.id });
    const e = await got;
    const low = e.notifications.find((n) => n.title === 'Low stock');
    assert.ok(low, JSON.stringify(e.notifications));
    assert.match(low.body, /at 4 each, reorder level 5/);
    assert.equal(low.important, true);
  });

  test('an item edit says which fields changed', async () => {
    const got = next(staff, (e) => e.collection === 'itemevents');
    await M.patch(`/api/items/${item.id}`).send({ name: 'Emulsion white', reorderLevel: 3 });
    const e = await got;
    assert.equal(e.notifications[0].title, 'Item updated');
    assert.match(e.notifications[0].body, /changed name, reorder level/);
  });

  test('a stock movement alone does not announce an item change', async () => {
    const quiet = nothing(staff, (e) => e.collection === 'items');
    await M.post(`/api/items/${item.id}/movements`).send({ kind: 'receipt', quantity: 1, location: wh.id });
    assert.equal(await quiet, true);
  });

  test('a dismissed low-stock alert is announced, then stops popping up while stock stays low', async () => {
    const tin = (await M.post('/api/items').send({ sku: 'PNT-2', name: 'Primer', unit: 'each', reorderLevel: 5, category: cat.id }))
      .body.item;
    await M.post(`/api/items/${tin.id}/movements`).send({ kind: 'receipt', quantity: 3, location: wh.id });

    const announced = next(staff, (e) => e.collection === 'items' && e.notifications.length > 0);
    assert.equal((await M.post(`/api/alerts/${tin.id}/dismiss`)).status, 200);
    const e = await announced;
    assert.equal(e.notifications[0].title, 'Low-stock alert dismissed');
    assert.match(e.notifications[0].body, /Primer \(PNT-2\) · Manager/);
    assert.equal(e.actorId, ctx.manager.id);

    const got = next(staff, (ev) => ev.collection === 'stockmovements' && ev.itemId === tin.id);
    await M.post(`/api/items/${tin.id}/movements`).send({ kind: 'issue', quantity: 1, location: wh.id });
    const issued = await got;
    assert.equal(issued.notifications.some((n) => n.title === 'Low stock'), false);
  });

  test('a category rename names the old and new name and the person', async () => {
    const got = next(staff, (e) => e.collection === 'categories' && e.notifications.length > 0);
    await M.patch(`/api/categories/${cat.id}`).send({ name: 'Paints & Finishes' });
    const e = await got;
    assert.equal(e.notifications[0].title, 'Category renamed');
    assert.match(e.notifications[0].body, /Paints → Paints & Finishes · Manager/);
    assert.equal(e.actorId, ctx.manager.id);
  });

  test('a new sign-up is announced to managers only, with no account data', async () => {
    const toManager = next(manager, (e) => e.collection === 'users');
    const staffQuiet = nothing(staff, (e) => e.collection === 'users');
    await request(app).post('/api/auth/signup').send({ name: 'Neha Gupta', email: 'neha@example.com', password: 'stock2024' });
    const e = await toManager;
    assert.equal(e.notifications[0].title, 'New sign-up');
    assert.equal(JSON.stringify(e).includes('passwordHash'), false);
    assert.equal(JSON.stringify(e).includes('neha@example.com'), false);
    assert.equal(await staffQuiet, true);
  });

  test('assigning locations tells that staff member', async () => {
    const got = next(staff, (e) => e.collection === 'me');
    await M.put(`/api/users/${ctx.staff.id}/locations`).send({ locationIds: [wh.id] });
    const e = await got;
    assert.equal(e.notifications[0].title, 'Your locations changed');
    assert.match(e.notifications[0].body, /WH/);
  });

  test("changing a password drops that user's live connections", async () => {
    const { token } = (await request(app).post('/api/auth/signup').send({ name: 'Asha', email: 'asha@example.com', password: 'first1234' })).body;
    const s = await open(token);
    const dropped = new Promise((r) => s.once('disconnect', r));
    await new Promise((r) => setTimeout(r, 1100)); // let the token's iat fall behind the change
    await api(token).post('/api/auth/change-password').send({ currentPassword: 'first1234', newPassword: 'second1234' });
    assert.equal(await dropped, 'io server disconnect');
    // The old token can no longer reconnect.
    await assert.rejects(open(token), /password was changed/);
  });

  test('a CSV import is announced once, with a count, not once per row', async () => {
    const events = [];
    const collect = (e) => e.collection === 'stockmovements' && events.push(e);
    staff.on('change', collect);
    const got = next(staff, (e) => e.collection === 'stockmovements');
    const res = await M.post('/api/import/receipts')
      .set('Content-Type', 'text/csv')
      .send('sku,location,quantity\nPNT-1,WH,1\nPNT-1,WH,2\nPNT-1,WH,3\n');
    assert.equal(res.body.imported, 3, JSON.stringify(res.body));
    const e = await got;
    assert.equal(e.actorId, ctx.manager.id);
    assert.equal(e.notifications[0].title, 'Receipts imported');
    assert.match(e.notifications[0].body, /3 receipts from a CSV file · Manager/);
    // Give any per-row events time to arrive: there must be none.
    await new Promise((r) => setTimeout(r, 1500));
    staff.off('change', collect);
    assert.equal(events.length, 1, JSON.stringify(events.map((x) => x.notifications[0]?.title)));
  });
});
