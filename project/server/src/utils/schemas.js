import { z } from 'zod';

// Shared zod building blocks for request validation.
export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid id');

export const nonEmptyText = (max) => z.string().trim().min(1, 'Required').max(max);
