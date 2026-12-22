import path from 'node:path';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

// Локальный запуск: корневой .env (../.env) и .env рядом с пакетом server (если есть).
// В Docker и CI переменные передаются напрямую, отсутствие файлов не является ошибкой.
loadDotenv({
  path: [path.resolve(process.cwd(), '../.env'), path.resolve(process.cwd(), '.env')],
  quiet: true,
});

const passwordPolicy = /^(?=.*[A-Za-z])(?=.*\d)[\s\S]*$/;

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  APP_VERSION: z.string().default('0.1.0'),

  // База данных
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL обязателен')
    .refine(
      (value) => value.startsWith('postgresql://') || value.startsWith('postgres://'),
      'DATABASE_URL должен начинаться с postgresql:// или postgres://',
    ),

  // Аутентификация
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET должен содержать минимум 32 символа'),
  ACCESS_TOKEN_TTL: z
    .string()
    .regex(/^\d+[smhd]$/, 'ACCESS_TOKEN_TTL должен иметь формат вида 15m, 1h, 7d')
    .default('15m'),
  REFRESH_TOKEN_TTL_DAYS: z.coerce
    .number()
    .int()
    .min(1, 'REFRESH_TOKEN_TTL_DAYS должен быть от 1 до 30')
    .max(30, 'REFRESH_TOKEN_TTL_DAYS должен быть от 1 до 30')
    .default(7),

  // Лимиты запросов (окна фиксированы в middleware/rateLimit.ts; для нагрузочных
  // прогонов лимиты можно временно поднять через env, см. docker-compose.load.yml)
  RATE_LIMIT_GLOBAL_MAX: z.coerce.number().int().min(1).default(300),
  RATE_LIMIT_LOGIN_MAX: z.coerce.number().int().min(1).default(10),
  RATE_LIMIT_REGISTER_MAX: z.coerce.number().int().min(1).default(5),
  RATE_LIMIT_REFRESH_MAX: z.coerce.number().int().min(1).default(30),

  // Seed администратора (локальная разработка и демонстрация)
  SEED_ADMIN_EMAIL: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email('SEED_ADMIN_EMAIL должен быть корректным email'))
    .default('admin@library.local'),
  SEED_ADMIN_PASSWORD: z
    .string()
    .min(8, 'SEED_ADMIN_PASSWORD должен содержать минимум 8 символов')
    .max(128, 'SEED_ADMIN_PASSWORD слишком длинный')
    .regex(passwordPolicy, 'SEED_ADMIN_PASSWORD должен содержать буквы и цифры')
    .default('bubich1234'),
  SEED_ADMIN_FULL_NAME: z.string().trim().min(1).max(150).default('Администратор библиотеки'),
});

export type Env = z.infer<typeof envSchema>;

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Некорректные переменные окружения:', parsed.error.issues);
  process.exit(1);
}

export const env: Env = parsed.data;
