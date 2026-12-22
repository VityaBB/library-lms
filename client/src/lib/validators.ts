import { z } from 'zod';

const phoneRegex = /^[0-9+()\-\s]{7,20}$/;

const emailField = z.string().trim().min(1, 'Введите email').pipe(z.email('Некорректный email'));

const passwordField = z
  .string()
  .min(8, 'Пароль должен содержать минимум 8 символов')
  .max(128, 'Пароль слишком длинный')
  .regex(/^(?=.*[A-Za-z])(?=.*\d)[\s\S]*$/, 'Пароль должен содержать буквы и цифры');

export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, 'Введите пароль'),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(1, 'Введите ФИО').max(150, 'ФИО слишком длинное'),
    email: emailField,
    phone: z
      .string()
      .trim()
      .refine((value) => value === '' || phoneRegex.test(value), 'Некорректный номер телефона'),
    password: passwordField,
    confirmPassword: z.string().min(1, 'Повторите пароль'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Пароли не совпадают',
    path: ['confirmPassword'],
  });

export type RegisterFormValues = z.infer<typeof registerSchema>;

export const profileSchema = z.object({
  fullName: z.string().trim().min(1, 'Введите ФИО').max(150, 'ФИО слишком длинное'),
  phone: z
    .string()
    .trim()
    .refine((value) => value === '' || phoneRegex.test(value), 'Некорректный номер телефона'),
});

export type ProfileFormValues = z.infer<typeof profileSchema>;

export const passwordChangeSchema = z
  .object({
    currentPassword: z.string().min(1, 'Введите текущий пароль'),
    newPassword: passwordField,
    confirmPassword: z.string().min(1, 'Повторите новый пароль'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Пароли не совпадают',
    path: ['confirmPassword'],
  });

export type PasswordChangeFormValues = z.infer<typeof passwordChangeSchema>;

export const authorFormSchema = z.object({
  firstName: z.string().trim().min(1, 'Введите имя').max(100, 'Имя слишком длинное'),
  lastName: z.string().trim().min(1, 'Введите фамилию').max(100, 'Фамилия слишком длинная'),
  bio: z.string().trim().max(5000, 'Биография слишком длинная'),
  birthYear: z
    .string()
    .trim()
    .refine(
      (value) =>
        value === '' || (/^\d{4}$/.test(value) && Number(value) >= 1000 && Number(value) <= 2100),
      'Укажите год от 1000 до 2100',
    ),
});

export type AuthorFormValues = z.infer<typeof authorFormSchema>;

export const genreFormSchema = z.object({
  name: z.string().trim().min(1, 'Введите название жанра').max(100, 'Название слишком длинное'),
});

export type GenreFormValues = z.infer<typeof genreFormSchema>;

export const createUserFormSchema = z.object({
  fullName: z.string().trim().min(1, 'Введите ФИО').max(150, 'ФИО слишком длинное'),
  email: emailField,
  phone: z
    .string()
    .trim()
    .refine((value) => value === '' || phoneRegex.test(value), 'Некорректный номер телефона'),
  password: passwordField,
  role: z.enum(['reader', 'admin']),
});

export type CreateUserFormValues = z.infer<typeof createUserFormSchema>;

const MAX_BOOK_YEAR = new Date().getFullYear() + 1;

export const bookFormSchema = z.object({
  title: z.string().trim().min(1, 'Введите название').max(255, 'Название слишком длинное'),
  isbn: z
    .string()
    .trim()
    .max(17, 'ISBN слишком длинный')
    .regex(/^[0-9Xx\-\s]*$/, 'ISBN может содержать только цифры, X, дефисы и пробелы'),
  description: z.string().trim().max(5000, 'Описание слишком длинное'),
  publicationYear: z
    .string()
    .trim()
    .refine(
      (value) =>
        value === '' ||
        (/^\d{4}$/.test(value) && Number(value) >= 1000 && Number(value) <= MAX_BOOK_YEAR),
      `Укажите год от 1000 до ${MAX_BOOK_YEAR}`,
    ),
  publisher: z.string().trim().max(150, 'Издательство слишком длинное'),
  genreId: z.string(),
  coverUrl: z
    .string()
    .trim()
    .max(2048, 'URL слишком длинный')
    .refine(
      (value) => value === '' || /^https?:\/\/\S+$/i.test(value),
      'Укажите URL, начинающийся с http:// или https://',
    ),
  authorIds: z
    .array(z.string())
    .min(1, 'Выберите хотя бы одного автора')
    .max(10, 'Не более 10 авторов'),
});

export type BookFormValues = z.infer<typeof bookFormSchema>;
