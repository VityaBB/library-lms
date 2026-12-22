import { z } from 'zod';

export const genreInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'Название жанра обязательно')
      .max(100, 'Название слишком длинное'),
  })
  .strict();

export type GenreInput = z.infer<typeof genreInputSchema>;
