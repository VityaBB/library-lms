import type { NextFunction, Request, Response } from 'express';
import { pool } from '../db/pool.js';
import { AppError } from '../shared/AppError.js';
import { uuidSchema } from '../shared/schemas.js';
import { verifyAccessToken } from '../shared/tokens.js';
import type { PublicUser } from '../shared/user.js';
import { findUserById, mapUserRow } from '../modules/users/users.repository.js';

function extractBearerToken(header: string | undefined): string | null {
  if (!header) {
    return null;
  }
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return match?.[1] ?? null;
}

async function authenticateRequest(req: Request): Promise<void> {
  const token = extractBearerToken(req.headers.authorization);

  if (!token) {
    throw new AppError('UNAUTHORIZED', 401, 'Требуется аутентификация');
  }

  const payload = verifyAccessToken(token);

  if (!uuidSchema.safeParse(payload.sub).success) {
    throw new AppError('UNAUTHORIZED', 401, 'Недействительный токен');
  }

  const userRow = await findUserById(pool, payload.sub);

  if (!userRow) {
    throw new AppError('UNAUTHORIZED', 401, 'Пользователь не найден');
  }

  if (!userRow.is_active) {
    throw new AppError('USER_BLOCKED', 403, 'Учётная запись заблокирована');
  }

  req.user = mapUserRow(userRow);
}

/**
 * Проверяет access-JWT и актуальность пользователя в БД (блокировка и смена роли
 * применяются немедленно, без ожидания истечения токена).
 */
export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  void authenticateRequest(req).then(
    () => next(),
    (error: unknown) => next(error),
  );
}

export function getAuthUser(req: Request): PublicUser {
  if (!req.user) {
    throw new AppError('UNAUTHORIZED', 401, 'Требуется аутентификация');
  }
  return req.user;
}
