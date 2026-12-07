import { HttpError } from './HttpError.js';

// Parses `data` with a zod schema; throws a 400 listing each invalid field.
export function parse(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    throw HttpError.badRequest('Validation failed', details);
  }
  return result.data;
}
