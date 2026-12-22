import { z } from 'zod';
import { limitSchema, pageSchema, uuidSchema } from '../../shared/schemas.js';

const reservationStatusSchema = z.enum(['active', 'fulfilled', 'cancelled', 'expired']);

export const createReservationSchema = z.object({ bookId: uuidSchema }).strict();

export type CreateReservationInput = z.infer<typeof createReservationSchema>;

export const listMyReservationsQuerySchema = z
  .object({
    status: reservationStatusSchema.optional(),
    page: pageSchema,
    limit: limitSchema,
  })
  .strict();

export type ListMyReservationsQuery = z.infer<typeof listMyReservationsQuerySchema>;

export const listReservationsQuerySchema = z
  .object({
    bookId: uuidSchema.optional(),
    status: reservationStatusSchema.optional(),
    page: pageSchema,
    limit: limitSchema,
  })
  .strict();

export type ListReservationsQuery = z.infer<typeof listReservationsQuerySchema>;
