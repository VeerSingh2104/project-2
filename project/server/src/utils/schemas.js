import { z } from 'zod';

// Shared zod building blocks for request validation.
// Ids are Postgres uuids.
export const id = z.string().uuid('Must be a valid id');
// Old name, kept while the remaining routes move over from MongoDB.
export const objectId = id;

export const nonEmptyText = (max) => z.string().trim().min(1, 'Required').max(max);

// One password rule for sign-up, change-password and manager-created accounts.
export const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(100, 'Password must be at most 100 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');
