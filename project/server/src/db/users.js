import bcrypt from 'bcryptjs';
import { asc, eq, getTableColumns, sql } from 'drizzle-orm';
import { env } from '../config/env.js';
import { db } from './client.js';
import { locations, ROLES, userLocations, users } from './schema.js';

export { ROLES };

export const hashPassword = (plain) => bcrypt.hash(plain, 10);
export const checkPassword = (user, plain) => bcrypt.compare(plain, user.passwordHash);

// The user's assigned locations as [{ id, code, name }], built inside the same
// query as the user row: requireAuth runs this on every request, so it is one
// round trip, not two. Written with explicit aliases: inside a select list
// Drizzle prints columns without their table, which in a correlated subquery
// would bind "id" to the wrong table.
const assignedLocations = sql`coalesce((
  select json_agg(json_build_object('id', l.id, 'code', l.code, 'name', l.name) order by l.code)
    from ${userLocations} ul
    join ${locations} l on l.id = ul.location_id
   where ul.user_id = ${sql.raw(`"${env.dbSchema}"."users"."id"`)}
), '[]'::json)`;

const withLocations = { ...getTableColumns(users), assignedLocations };

export async function findUserById(id, tx = db) {
  const [user] = await tx.select(withLocations).from(users).where(eq(users.id, id));
  return user ?? null;
}

export async function findUserByEmail(email, tx = db) {
  const [user] = await tx.select(withLocations).from(users).where(eq(users.email, email));
  return user ?? null;
}

export async function listUsers() {
  return db.select(withLocations).from(users).orderBy(asc(users.role), asc(users.name));
}

export async function createUser({ email, name, role, password, updatedBy = null }) {
  const [user] = await db
    .insert(users)
    .values({ email, name, role, passwordHash: await hashPassword(password), updatedBy })
    .returning();
  return { ...user, assignedLocations: [] };
}

// Shape sent to the client: never includes the password hash.
export function userToPublic(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    active: user.active,
    assignedLocations: user.assignedLocations ?? [],
  };
}

// True if this user may record movements at the given location.
export function canActAt(user, locationId) {
  if (user.role === ROLES.MANAGER) return true;
  return (user.assignedLocations ?? []).some((loc) => loc.id === String(locationId));
}
