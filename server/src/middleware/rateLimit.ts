import type { Request } from 'express';
import { ipKeyGenerator, rateLimit, type RateLimitRequestHandler } from 'express-rate-limit';

export interface RateLimitOptions {
  windowMs?: number;
  limit?: number;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

function getRequestId(req: Request): string {
  return typeof req.id === 'string' ? req.id : '';
}

function createLimiter(
  windowMs: number,
  limit: number,
  keyGenerator?: (req: Request) => string,
): RateLimitRequestHandler {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ...(keyGenerator
      ? {
          keyGenerator: (req) => keyGenerator(req),
        }
      : {}),
    handler: (req, res) => {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      res.status(429).json({
        error: {
          code: 'TOO_MANY_REQUESTS',
          message: 'Слишком много запросов. Попробуйте позже.',
          details: [],
          requestId: getRequestId(req),
        },
      });
    },
  });
}

function getLoginKey(req: Request): string {
  const ipPart = ipKeyGenerator(req.ip ?? 'unknown');
  const body: unknown = req.body;
  let email = '';

  if (typeof body === 'object' && body !== null && 'email' in body) {
    const rawEmail = (body as { email?: unknown }).email;
    if (typeof rawEmail === 'string') {
      email = rawEmail.trim().toLowerCase();
    }
  }

  return `${ipPart}:${email}`;
}

/** Глобальный лимит: 300 запросов за 15 минут на IP. */
export function createGlobalRateLimiter(options: RateLimitOptions = {}): RateLimitRequestHandler {
  return createLimiter(options.windowMs ?? 15 * MINUTE_MS, options.limit ?? 300);
}

/** Вход: 10 попыток за 15 минут на IP + email. */
export function createLoginRateLimiter(options: RateLimitOptions = {}): RateLimitRequestHandler {
  return createLimiter(options.windowMs ?? 15 * MINUTE_MS, options.limit ?? 10, getLoginKey);
}

/** Регистрация: 5 попыток в час на IP. */
export function createRegisterRateLimiter(options: RateLimitOptions = {}): RateLimitRequestHandler {
  return createLimiter(options.windowMs ?? HOUR_MS, options.limit ?? 5);
}

/** Обновление токена: 30 запросов за 15 минут на IP. */
export function createRefreshRateLimiter(options: RateLimitOptions = {}): RateLimitRequestHandler {
  return createLimiter(options.windowMs ?? 15 * MINUTE_MS, options.limit ?? 30);
}
