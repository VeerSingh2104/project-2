// Creates (or resets) the demo accounts. Safe to run repeatedly.
// The full demo-data seed comes later; this is just enough to sign in.
import { env } from '../config/env.js';
import { connectDb, disconnectDb } from '../db.js';
import { User, ROLES } from '../models/User.js';

const DEMO_USERS = [
  { email: 'manager@demo.com', name: 'Meera Sharma', role: ROLES.MANAGER, password: 'Manager123!' },
  { email: 'staff@demo.com', name: 'Rahul Verma', role: ROLES.STAFF, password: 'Staff123!' },
];

async function main() {
  await connectDb(env.mongoUri);
  for (const { password, ...fields } of DEMO_USERS) {
    const passwordHash = await User.hashPassword(password);
    await User.findOneAndUpdate(
      { email: fields.email },
      { ...fields, passwordHash, active: true },
      { upsert: true, runValidators: true }
    );
    console.log(`Upserted ${fields.role}: ${fields.email} / ${password}`);
  }
  await disconnectDb();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
