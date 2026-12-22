import { z } from 'zod';
import {
  booleanQuerySchema,
  emailSchema,
  limitSchema,
  orderSchema,
  pageSchema,
  passwordSchema,
  phoneSchema,
} from '../../shared/schemas.js';

const fullNameSchema = z
  .string()
  .trim()
  .min(1, 'ФИО не может быть пустым')
  .max(150, 'ФИО слишком длинное');

export const updateMeSchema = z
  .object({
    fullName: fullNameSchema.optional(),
    phone: phoneSchema.nullable().optional(),
  })
  .strict()
  .refine((data) => data.fullName !== undefined || data.phone !== undefined, {
    message: 'Нужно указать хотя бы одно поле для изменения',
  });

export type UpdateMeInput = z.infer<typeof updateMeSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Введите текущий пароль').max(128, 'Пароль слишком длинный'),
    newPassword: passwordSchema,
  })
  .strict();

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const createUserSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    fullName: fullNameSchema,
    phone: phoneSchema.nullable().optional(),
    role: z.enum(['reader', 'admin']).default('reader'),
  })
  .strict();

export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z
  .object({
    fullName: fullNameSchema.optional(),
    phone: phoneSchema.nullable().optional(),
    isActive: z.boolean().optional(),
    role: z.enum(['reader', 'admin']).optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.fullName !== undefined ||
      data.phone !== undefined ||
      data.isActive !== undefined ||
      data.role !== undefined,
    { message: 'Нужно указать хотя бы одно поле для изменения' },
  );

export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const listUsersQuerySchema = z
  .object({
    q: z.string().trim().max(100, 'Поисковая строка слишком длинная').optional(),
    role: z.enum(['reader', 'admin']).optional(),
    isActive: booleanQuerySchema.optional(),
    page: pageSchema,
    limit: limitSchema,
    sort: z.enum(['createdAt', 'fullName', 'email']).default('createdAt'),
    order: orderSchema.default('desc'),
  })
  .strict();

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
