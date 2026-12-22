import type { CookieOptions, Request, Response } from 'express';
import { env } from '../config/env.js';

export const REFRESH_COOKIE_NAME = 'refresh_token';
export const REFRESH_COOKIE_PATH = '/api/auth';

const DAY_MS = 24 * 60 * 60 * 1000;

function baseCookieOptions(req: Request): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    // За nginx с HTTPS req.secure === true (trust proxy + X-Forwarded-Proto); локально по HTTP — false.
    secure: req.secure,
    path: REFRESH_COOKIE_PATH,
  };
}

export function setRefreshCookie(res: Response, req: Request, token: string): void {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    ...baseCookieOptions(req),
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * DAY_MS,
  });
}

export function clearRefreshCookie(res: Response, req: Request): void {
  res.clearCookie(REFRESH_COOKIE_NAME, baseCookieOptions(req));
}

export function getRefreshToken(req: Request): string | undefined {
  const cookies: unknown = req.cookies;

  if (typeof cookies !== 'object' || cookies === null) {
    return undefined;
  }

  const value = (cookies as Record<string, unknown>)[REFRESH_COOKIE_NAME];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}
