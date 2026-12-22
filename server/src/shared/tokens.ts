import { createHash, randomBytes } from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env.js';
import type { UserRole } from './user.js';
import { AppError } from './AppError.js';

const JWT_ISSUER = 'library-lms';
const JWT_AUDIENCE = 'library-lms-client';

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
}

export function signAccessToken(user: { id: string; role: UserRole }): string {
  return jwt.sign({ role: user.role }, env.JWT_ACCESS_SECRET, {
    subject: user.id,
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    expiresIn: env.ACCESS_TOKEN_TTL as SignOptions['expiresIn'],
    algorithm: 'HS256',
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  let decoded: string | jwt.JwtPayload;

  try {
    decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      algorithms: ['HS256'],
    });
  } catch {
    throw new AppError('UNAUTHORIZED', 401, 'Недействительный или просроченный токен');
  }

  if (typeof decoded === 'string') {
    throw new AppError('UNAUTHORIZED', 401, 'Недействительный токен');
  }

  const payload = decoded as { sub?: unknown; role?: unknown };

  if (typeof payload.sub !== 'string' || (payload.role !== 'reader' && payload.role !== 'admin')) {
    throw new AppError('UNAUTHORIZED', 401, 'Недействительный токен');
  }

  return { sub: payload.sub, role: payload.role };
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function generateRefreshToken(): {
  token: string;
  tokenHash: string;
  expiresAt: Date;
} {
  const token = randomBytes(32).toString('base64url');
  const tokenHash = hashRefreshToken(token);
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  return { token, tokenHash, expiresAt };
}
