// Reads and validates environment variables once at startup, so a missing
// secret fails loudly at boot instead of at the first request that needs it.

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const env = {
  port: Number(process.env.PORT) || 4000,
  mongoUri: required('MONGODB_URI'),
  jwtSecret: required('JWT_SECRET'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  // Behind a host's proxy (Render, etc.) set TRUST_PROXY=1 so rate limits see the real client IP.
  trustProxy: Number(process.env.TRUST_PROXY) || 0,
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};
