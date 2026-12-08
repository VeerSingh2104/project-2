// Shared test setup: points the app at its own Postgres schema
// (inventory_test, in the dev Supabase project), rebuilds it from the
// migrations, and creates one manager and one staff user with tokens.
import request from 'supertest';

process.env.DB_SCHEMA = process.env.TEST_DB_SCHEMA || 'inventory_test';
if (!process.env.DB_SCHEMA.endsWith('_test')) {
  // The suite drops the schema; refuse anything that isn't clearly a test schema.
  throw new Error(`Refusing to run tests against non-test schema: ${process.env.DB_SCHEMA}`);
}
process.env.JWT_SECRET ||= 'test-secret';

// Imported after the env is set, because config/env.js reads it at import time.
const { createApp } = await import('../src/app.js');
const { sql, closeDb: closePool } = await import('../src/db/client.js');
const { migrate } = await import('../src/db/migrate.js');
const { createUser, ROLES } = await import('../src/db/users.js');

export const app = createApp();
export { sql };

// A well-formed id that matches nothing, for 404 checks.
export const MISSING_ID = '00000000-0000-4000-8000-000000000000';

export async function resetDb() {
  // Dropping the schema is the only way to clear the append-only tables:
  // the database refuses DELETE and TRUNCATE on them, by design.
  await sql.unsafe(`DROP SCHEMA IF EXISTS "${process.env.DB_SCHEMA}" CASCADE`);
  await migrate(sql, process.env.DB_SCHEMA);

  const password = 'Password123!';
  const manager = await createUser({ email: 'm@test.com', name: 'Manager', role: ROLES.MANAGER, password });
  const staff = await createUser({ email: 's@test.com', name: 'Staff', role: ROLES.STAFF, password });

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
  await closePool();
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
