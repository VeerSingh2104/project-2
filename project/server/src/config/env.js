// Reads and validates environment variables once at startup, so a missing
// secret fails loudly at boot instead of at the first request that needs it.

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

// The Postgres schema the app's tables live in. Never "public": Supabase's
// Data API exposes that one. The test suite uses its own (inventory_test).
function dbSchema() {
  const name = process.env.DB_SCHEMA || 'inventory';
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(name) || name === 'public') {
    throw new Error(`DB_SCHEMA must be a lower-case identifier other than "public", got "${name}"`);
  }
  return name;
}

// An IANA time zone such as Asia/Kolkata. Checked here, so a typo fails at
// boot rather than as a database error on the first dashboard request.
function timeZone() {
  const name = process.env.APP_TIMEZONE || 'Asia/Kolkata';
  try {
    new Intl.DateTimeFormat('en', { timeZone: name });
  } catch {
    throw new Error(`APP_TIMEZONE must be an IANA time zone such as Asia/Kolkata, got "${name}"`);
  }
  return name;
}

export const env = {
  port: Number(process.env.PORT) || 4000,
  // Postgres (Supabase session pooler in dev and production). Checked where
  // the pool is created, so scripts that never touch the DB don't need it.
  databaseUrl: process.env.DATABASE_URL,
  dbSchema: dbSchema(),
  // The free tier's session pooler allows ~15 connections in all: leave room for
  // a second instance during a redeploy, scripts and the dashboard.
  dbPoolMax: Number(process.env.DB_POOL_MAX) || 5,
  // The business's time zone: "today" and "this week" on the dashboard follow
  // it, not the server's clock (Render runs in UTC). An IANA name.
  timeZone: timeZone(),
  jwtSecret: required('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  // Behind a host's proxy (Render, etc.) set TRUST_PROXY=1 so rate limits see the real client IP.
  trustProxy: Number(process.env.TRUST_PROXY) || 0,
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};
