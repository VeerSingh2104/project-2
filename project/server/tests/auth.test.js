// Authentication: sign-in, public sign-up, change password, session
// invalidation and rate limiting.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, api, resetDb, closeDb } from './helpers.js';

let M;

before(async () => {
  const ctx = await resetDb();
  M = api(ctx.managerToken);
});
after(closeDb);

const post = (url, body) => request(app).post(url).send(body);
const signup = (body) => post('/api/auth/signup', body);

describe('sign in', () => {
  test('returns a token and the user, never the password hash', async () => {
    const res = await post('/api/auth/login', { email: 'M@Test.com ', password: 'Password123!' });
    assert.equal(res.status, 200);
    assert.ok(res.body.token);
    assert.equal(res.body.user.role, 'manager');
    assert.equal(JSON.stringify(res.body).includes('passwordHash'), false);
  });

  test('same message for an unknown email and a wrong password', async () => {
    const a = await post('/api/auth/login', { email: 'nobody@test.com', password: 'Password123!' });
    const b = await post('/api/auth/login', { email: 'm@test.com', password: 'wrong-password1' });
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.equal(a.body.error, b.body.error);
  });

  test('protected routes need a valid token', async () => {
    assert.equal((await request(app).get('/api/items')).status, 401);
    assert.equal((await request(app).get('/api/items').set('Authorization', 'Bearer not-a-token')).status, 401);
  });
});

describe('sign up', () => {
  test('creates a staff account with no locations and signs it in', async () => {
    const res = await signup({ name: 'Neha Gupta', email: 'Neha@Example.com', password: 'stock2024' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.user.role, 'staff');
    assert.equal(res.body.user.email, 'neha@example.com');
    assert.deepEqual(res.body.user.assignedLocations, []);

    const me = await api(res.body.token).get('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.body.user.name, 'Neha Gupta');
  });

  test('cannot choose a role', async () => {
    const res = await signup({ name: 'Sneaky', email: 'sneaky@example.com', password: 'stock2024', role: 'manager' });
    assert.equal(res.status, 400);
  });

  test('a new account can browse but cannot record movements or manage anything', async () => {
    const { token } = (await signup({ name: 'Ravi', email: 'ravi@example.com', password: 'stock2024' })).body;
    const R = api(token);
    assert.equal((await R.get('/api/items')).status, 200);
    assert.equal((await R.get('/api/users')).status, 403);
    assert.equal((await R.post('/api/categories').send({ name: 'Nope' })).status, 403);

    const cat = (await M.post('/api/categories').send({ name: 'Tools' })).body.category;
    const loc = (await M.post('/api/locations').send({ code: 'WH', name: 'Warehouse', type: 'warehouse' })).body.location;
    const item = (await M.post('/api/items').send({ sku: 'X-1', name: 'X', unit: 'each', reorderLevel: 0, category: cat.id })).body.item;
    const res = await R.post(`/api/items/${item.id}/movements`).send({ kind: 'receipt', quantity: 1, location: loc.id });
    assert.equal(res.status, 403);
  });

  test('rejects weak passwords, bad emails and duplicates', async () => {
    const weak = await signup({ name: 'A', email: 'a@example.com', password: 'short1' });
    assert.equal(weak.status, 400);
    assert.equal((await signup({ name: 'A', email: 'a@example.com', password: 'lettersonly' })).status, 400);
    assert.equal((await signup({ name: 'A', email: 'a@example.com', password: '12345678' })).status, 400);
    assert.equal((await signup({ name: 'A', email: 'not-an-email', password: 'stock2024' })).status, 400);

    const dup = await signup({ name: 'Again', email: 'NEHA@example.com', password: 'stock2024' });
    assert.equal(dup.status, 409);
  });

  test('managers creating users get the same password rule', async () => {
    const res = await M.post('/api/users').send({ name: 'T', email: 't@example.com', role: 'staff', password: 'password' });
    assert.equal(res.status, 400);
  });
});

describe('change password', () => {
  test('needs the current password and a valid, different new one', async () => {
    const { token } = (await signup({ name: 'Kiran', email: 'kiran@example.com', password: 'first1234' })).body;
    const K = api(token);
    const wrong = await K.post('/api/auth/change-password').send({ currentPassword: 'nope12345', newPassword: 'second1234' });
    assert.equal(wrong.status, 400);
    assert.equal(wrong.body.details[0].field, 'currentPassword');
    assert.equal(
      (await K.post('/api/auth/change-password').send({ currentPassword: 'first1234', newPassword: 'first1234' })).status,
      400
    );
    assert.equal((await K.post('/api/auth/change-password').send({ currentPassword: 'first1234', newPassword: 'weak' })).status, 400);
  });

  test('signs out other sessions; this one continues with the new token; new password works', async () => {
    const { token: oldToken } = (await signup({ name: 'Asha', email: 'asha@example.com', password: 'first1234' })).body;
    // JWT iat has 1-second resolution, so wait for the clock to tick past it.
    await new Promise((r) => setTimeout(r, 1100));

    const res = await api(oldToken)
      .post('/api/auth/change-password')
      .send({ currentPassword: 'first1234', newPassword: 'second1234' });
    assert.equal(res.status, 200);

    const old = await api(oldToken).get('/api/auth/me');
    assert.equal(old.status, 401);
    assert.match(old.body.error, /password was changed/);
    assert.equal((await api(res.body.token).get('/api/auth/me')).status, 200);

    assert.equal((await post('/api/auth/login', { email: 'asha@example.com', password: 'first1234' })).status, 401);
    assert.equal((await post('/api/auth/login', { email: 'asha@example.com', password: 'second1234' })).status, 200);
  });
});

// Last: once a limit trips it stays tripped for this app instance.
describe('rate limiting', () => {
  test('repeated failed sign-ins are blocked with 429', async () => {
    let status;
    for (let i = 0; i < 12 && status !== 429; i++) {
      status = (await post('/api/auth/login', { email: 'm@test.com', password: `guess-${i}x` })).status;
    }
    assert.equal(status, 429);
    // Even the right password is refused until the window passes.
    const res = await post('/api/auth/login', { email: 'm@test.com', password: 'Password123!' });
    assert.equal(res.status, 429);
    assert.match(res.body.error, /Too many/);
  });

  test('mass sign-up from one address is blocked with 429', async () => {
    let status;
    for (let i = 0; i < 12 && status !== 429; i++) {
      status = (await signup({ name: `Bot ${i}`, email: `bot${i}@example.com`, password: 'stock2024' })).status;
    }
    assert.equal(status, 429);
  });
});
