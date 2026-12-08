import { z } from 'zod';

// Shared zod building blocks for request validation.
export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid id');

export const nonEmptyText = (max) => z.string().trim().min(1, 'Required').max(max);

// One password rule for sign-up, change-password and manager-created accounts.
export const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(100, 'Password must be at most 100 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');
