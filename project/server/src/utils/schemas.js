import { z } from 'zod';

// Shared zod building blocks for request validation.
// Ids are Postgres uuids.
export const id = z.string().uuid('Must be a valid id');

export const nonEmptyText = (max) => z.string().trim().min(1, 'Required').max(max);

// Shared by the item form and the CSV import, so both accept the same SKUs.
export const sku = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9._-]{0,39}$/, 'SKU must be 1-40 letters, digits, dots, dashes or underscores');

// Whole units only: fractional quantities would make the ledger sum subject
// to floating-point drift. See docs/decisions.md.
export const quantity = z.number().int('Quantity must be a whole number').max(1_000_000, 'At most 1,000,000');

// One password rule for sign-up, change-password and manager-created accounts.
export const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(100, 'Password must be at most 100 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');
