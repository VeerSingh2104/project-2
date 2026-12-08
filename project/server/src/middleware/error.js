import mongoose from 'mongoose';
import { HttpError } from '../utils/HttpError.js';

export function notFoundHandler(req, _res, next) {
  next(HttpError.notFound(`No route for ${req.method} ${req.originalUrl}`));
}

// Which field a unique index protects, for a readable 409.
const UNIQUE_FIELDS = {
  users_email_key: 'email',
  items_sku_key: 'SKU',
  locations_code_key: 'code',
  locations_name_key: 'name',
  categories_name_key: 'name',
};

// Drizzle wraps driver errors; the Postgres error (with its SQLSTATE code) is the cause.
const postgresError = (err) => (err?.cause?.code && err.cause.severity ? err.cause : err?.severity ? err : null);

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }

  const pg = postgresError(err);
  if (pg) {
    switch (pg.code) {
      // Unique index, e.g. email, SKU, location code.
      case '23505':
        return res.status(409).json({ error: `That ${UNIQUE_FIELDS[pg.constraint_name] || 'value'} is already in use` });
      // Foreign key: the row is referenced (delete) or refers to nothing (insert).
      case '23503':
        return res.status(409).json({ error: 'That change would break a link between records' });
      // A database CHECK constraint or trigger rule (e.g. SKU change).
      case '23514':
        return res.status(400).json({ error: pg.message });
      // Not a valid uuid in a URL param, e.g. /items/not-an-id
      case '22P02':
        return res.status(400).json({ error: 'Invalid id' });
      default:
        break;
    }
  }

  // MongoDB, while the remaining routes move over to Postgres.
  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ error: `Invalid ${err.path}` });
  }

  // Body that isn't valid JSON
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body is not valid JSON' });
  }

  console.error(err);
  return res.status(500).json({ error: 'Something went wrong on the server' });
}
