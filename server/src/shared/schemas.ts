import { z } from 'zod';

export const uuidSchema = z.uuid('Некорректный идентификатор');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(255, 'Email слишком длинный')
  .pipe(z.email('Некорректный email'));

export const passwordSchema = z
  .string()
  .min(8, 'Пароль должен содержать минимум 8 символов')
  .max(128, 'Пароль слишком длинный')
  .regex(
    /^(?=.*[A-Za-z])(?=.*\d)[\s\S]*$/,
    'Пароль должен содержать хотя бы одну латинскую букву и одну цифру',
  );

export const phoneSchema = z
  .string()
  .trim()
  .regex(/^[0-9+()\-\s]{7,20}$/, 'Некорректный номер телефона');

export const booleanQuerySchema = z.enum(['true', 'false']).transform((value) => value === 'true');

export const pageSchema = z.coerce
  .number()
  .int('page должен быть целым числом')
  .min(1, 'page должен быть не меньше 1')
  .default(1);

export const limitSchema = z.coerce
  .number()
  .int('limit должен быть целым числом')
  .min(1, 'limit должен быть не меньше 1')
  .max(100, 'limit не может превышать 100')
  .default(20);

export const orderSchema = z.enum(['asc', 'desc']);

export const idParamSchema = z.object({ id: uuidSchema }).strict();

export type IdParam = z.infer<typeof idParamSchema>;

export const bookIdParamSchema = z.object({ bookId: uuidSchema }).strict();

export type BookIdParam = z.infer<typeof bookIdParamSchema>;
