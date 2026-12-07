// Shared test setup: points the app at a separate *_test database, wipes it,
// and creates one manager and one staff user with ready-to-use tokens.
import mongoose from 'mongoose';
import request from 'supertest';

function testDbUri() {
  if (process.env.TEST_MONGODB_URI) return process.env.TEST_MONGODB_URI;
  const url = new URL(process.env.MONGODB_URI);
  url.pathname = '/inventory_test';
  return url.toString();
}

const uri = testDbUri();
if (!new URL(uri).pathname.endsWith('_test')) {
  // The suite drops the database; refuse to run against anything that isn't clearly a test DB.
  throw new Error(`Refusing to run tests against non-test database: ${new URL(uri).pathname}`);
}
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET ||= 'test-secret';

// Imported after the env is set, because config/env.js reads it at import time.
const { createApp } = await import('../src/app.js');
const { User, ROLES } = await import('../src/models/User.js');

export const app = createApp();

export async function resetDb() {
  if (mongoose.connection.readyState === 0) await mongoose.connect(uri);
  await mongoose.connection.db.dropDatabase();
  // Recreate indexes so unique constraints are active before the tests run.
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));

  const password = 'Password123!';
  const passwordHash = await User.hashPassword(password);
  const [manager, staff] = await User.create([
    { email: 'm@test.com', name: 'Manager', role: ROLES.MANAGER, passwordHash },
    { email: 's@test.com', name: 'Staff', role: ROLES.STAFF, passwordHash },
  ]);

  const login = async (email) =>
    (await request(app).post('/api/auth/login').send({ email, password })).body.token;

  return {
    manager,
    staff,
    managerToken: await login('m@test.com'),
    staffToken: await login('s@test.com'),
  };
}

export async function closeDb() {
  await mongoose.disconnect();
}

// Small helper: api(token).post('/api/x').send(...)
export function api(token) {
  const agent = request(app);
  const withAuth = (req) => req.set('Authorization', `Bearer ${token}`);
  return {
    get: (url) => withAuth(agent.get(url)),
    post: (url) => withAuth(agent.post(url)),
    patch: (url) => withAuth(agent.patch(url)),
    put: (url) => withAuth(agent.put(url)),
    delete: (url) => withAuth(agent.delete(url)),
  };
}
