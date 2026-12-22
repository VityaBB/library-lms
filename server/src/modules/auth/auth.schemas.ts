import { z } from 'zod';
import { emailSchema, passwordSchema, phoneSchema } from '../../shared/schemas.js';

export const registerSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    fullName: z.string().trim().min(1, 'ФИО обязательно').max(150, 'ФИО слишком длинное'),
    phone: phoneSchema.nullable().optional(),
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, 'Введите пароль').max(128, 'Пароль слишком длинный'),
  })
  .strict();

export type LoginInput = z.infer<typeof loginSchema>;
