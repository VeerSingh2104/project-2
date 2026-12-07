import mongoose from 'mongoose';

// Runs `fn(session)` inside a MongoDB transaction. Mongoose retries the whole
// callback on transient errors (e.g. write conflicts), so `fn` must be safe to
// re-run: do reads and writes inside it, side effects (responses, emails) after.
// Requires a replica set (Atlas, or a local single-node replica set).
export function withTransaction(fn) {
  return mongoose.connection.transaction(fn);
}
