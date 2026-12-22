import { z } from 'zod';
import { limitSchema, orderSchema, pageSchema } from '../../shared/schemas.js';

export const authorInputSchema = z
  .object({
    firstName: z.string().trim().min(1, 'Имя обязательно').max(100, 'Имя слишком длинное'),
    lastName: z.string().trim().min(1, 'Фамилия обязательна').max(100, 'Фамилия слишком длинная'),
    bio: z.string().trim().max(5000, 'Биография слишком длинная').nullable().optional(),
    birthYear: z
      .number()
      .int('Год рождения должен быть целым числом')
      .min(1000, 'Год рождения должен быть не меньше 1000')
      .max(2100, 'Год рождения должен быть не больше 2100')
      .nullable()
      .optional(),
  })
  .strict();

export type AuthorInput = z.infer<typeof authorInputSchema>;

export const listAuthorsQuerySchema = z
  .object({
    q: z.string().trim().max(100, 'Поисковая строка слишком длинная').optional(),
    page: pageSchema,
    limit: limitSchema,
    sort: z.enum(['lastName', 'firstName']).default('lastName'),
    order: orderSchema.default('asc'),
  })
  .strict();

export type ListAuthorsQuery = z.infer<typeof listAuthorsQuerySchema>;
