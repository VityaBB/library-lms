import { z } from 'zod';
import {
  booleanQuerySchema,
  limitSchema,
  orderSchema,
  pageSchema,
  uuidSchema,
} from '../../shared/schemas.js';

const MAX_PUBLICATION_YEAR = new Date().getFullYear() + 1;

export const bookInputSchema = z
  .object({
    title: z.string().trim().min(1, 'Название обязательно').max(255, 'Название слишком длинное'),
    isbn: z
      .string()
      .trim()
      .max(17, 'ISBN слишком длинный')
      .regex(/^[0-9Xx\-\s]*$/, 'ISBN может содержать только цифры, X, дефисы и пробелы')
      .nullable()
      .optional(),
    description: z.string().trim().max(5000, 'Описание слишком длинное').nullable().optional(),
    publicationYear: z
      .number()
      .int('Год публикации должен быть целым числом')
      .min(1000, 'Год публикации должен быть не меньше 1000')
      .max(MAX_PUBLICATION_YEAR, `Год публикации не может быть больше ${MAX_PUBLICATION_YEAR}`)
      .nullable()
      .optional(),
    publisher: z.string().trim().max(150, 'Издательство слишком длинное').nullable().optional(),
    genreId: uuidSchema.nullable().optional(),
    coverUrl: z
      .string()
      .trim()
      .max(2048, 'URL обложки слишком длинный')
      .url('Некорректный URL обложки')
      .refine(
        (url) => url.startsWith('http://') || url.startsWith('https://'),
        'URL обложки должен начинаться с http:// или https://',
      )
      .nullable()
      .optional(),
    authorIds: z
      .array(uuidSchema)
      .min(1, 'Укажите хотя бы одного автора')
      .max(10, 'Не более 10 авторов')
      .refine((ids) => new Set(ids).size === ids.length, 'Авторы не должны повторяться'),
  })
  .strict();

export type BookInput = z.infer<typeof bookInputSchema>;

export const listBooksQuerySchema = z
  .object({
    q: z.string().trim().max(100, 'Поисковая строка слишком длинная').optional(),
    genreId: uuidSchema.optional(),
    authorId: uuidSchema.optional(),
    available: booleanQuerySchema.optional(),
    page: pageSchema,
    limit: limitSchema,
    sort: z.enum(['title', 'publicationYear', 'createdAt']).default('title'),
    order: orderSchema.default('asc'),
  })
  .strict();

export type ListBooksQuery = z.infer<typeof listBooksQuerySchema>;
