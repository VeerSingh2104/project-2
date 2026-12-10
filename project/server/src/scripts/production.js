// Preloaded (node --import) by the prod:* npm scripts, before env.js reads the
// environment. Dev and production share one Supabase project: local work uses
// the schema named in .env (inventory_dev), the live site uses "inventory".
// Doing it here keeps the scripts cross-platform (no VAR=x prefix on Windows).
process.env.DB_SCHEMA = 'inventory';
// The live API already holds its own pool on the same project.
process.env.DB_POOL_MAX = '2';
