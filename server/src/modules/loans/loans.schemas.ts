import { z } from 'zod';
import { limitSchema, orderSchema, pageSchema, uuidSchema } from '../../shared/schemas.js';

export const issueLoanSchema = z
  .object({
    copyId: uuidSchema,
    readerId: uuidSchema,
    dueAt: z.iso.datetime({ offset: true }).optional(),
  })
  .strict();

export type IssueLoanInput = z.infer<typeof issueLoanSchema>;

export const listLoansQuerySchema = z
  .object({
    status: z.enum(['active', 'returned', 'overdue']).optional(),
    readerId: uuidSchema.optional(),
    bookId: uuidSchema.optional(),
    q: z.string().trim().max(100, 'Поисковая строка слишком длинная').optional(),
    page: pageSchema,
    limit: limitSchema,
    sort: z.enum(['issuedAt', 'dueAt', 'returnedAt']).default('issuedAt'),
    order: orderSchema.default('desc'),
  })
  .strict();

export type ListLoansQuery = z.infer<typeof listLoansQuerySchema>;

export const listMyLoansQuerySchema = z
  .object({
    status: z.enum(['active', 'returned', 'overdue']).optional(),
    page: pageSchema,
    limit: limitSchema,
  })
  .strict();

export type ListMyLoansQuery = z.infer<typeof listMyLoansQuerySchema>;
