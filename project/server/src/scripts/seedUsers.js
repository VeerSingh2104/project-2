// Creates (or resets) the demo accounts. Safe to run repeatedly.
// The full demo data is `npm run seed:demo`; this is just enough to sign in.
import { env } from '../config/env.js';
import { db, sql, closeDb } from '../db/client.js';
import { migrate } from '../db/migrate.js';
import { users, ROLES } from '../db/schema.js';
import { hashPassword } from '../db/users.js';

const DEMO_USERS = [
  { email: 'manager@demo.com', name: 'Meera Sharma', role: ROLES.MANAGER, password: 'Manager123!' },
  { email: 'staff@demo.com', name: 'Rahul Verma', role: ROLES.STAFF, password: 'Staff123!' },
];

async function main() {
  await migrate(sql, env.dbSchema);
  for (const { password, ...fields } of DEMO_USERS) {
    const passwordHash = await hashPassword(password);
    const now = new Date();
    await db
      .insert(users)
      .values({ ...fields, passwordHash, active: true })
      .onConflictDoUpdate({
        target: users.email,
        set: { name: fields.name, role: fields.role, passwordHash, active: true, passwordChangedAt: now, updatedAt: now },
      });
    console.log(`Upserted ${fields.role}: ${fields.email} / ${password}`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(closeDb);
