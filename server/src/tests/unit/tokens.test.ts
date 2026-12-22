import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { env } from '../../config/env.js';
import { AppError } from '../../shared/AppError.js';
import { buildPageMeta } from '../../shared/pagination.js';
import {
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
  verifyAccessToken,
} from '../../shared/tokens.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';

function expectUnauthorized(action: () => unknown): void {
  try {
    action();
    expect.unreachable('Ожидалась ошибка UNAUTHORIZED');
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: 'UNAUTHORIZED', statusCode: 401 });
  }
}

describe('access token', () => {
  it('signs and verifies payload', () => {
    const token = signAccessToken({ id: USER_ID, role: 'admin' });
    expect(verifyAccessToken(token)).toEqual({ sub: USER_ID, role: 'admin' });
  });

  it('rejects a tampered token', () => {
    const token = signAccessToken({ id: USER_ID, role: 'reader' });
    expectUnauthorized(() => verifyAccessToken(`${token}x`));
  });

  it('rejects a token signed with another secret', () => {
    const foreignToken = jwt.sign({ role: 'admin' }, 'another-secret-0123456789abcdef0123456789', {
      subject: USER_ID,
      issuer: 'library-lms',
      audience: 'library-lms-client',
      expiresIn: '15m',
    });
    expectUnauthorized(() => verifyAccessToken(foreignToken));
  });

  it('rejects an expired token', () => {
    const expiredToken = jwt.sign({ role: 'reader' }, env.JWT_ACCESS_SECRET, {
      subject: USER_ID,
      issuer: 'library-lms',
      audience: 'library-lms-client',
      expiresIn: -1,
    });
    expectUnauthorized(() => verifyAccessToken(expiredToken));
  });
});

describe('refresh token', () => {
  it('generates opaque token, deterministic sha-256 hash and future expiry', () => {
    const first = generateRefreshToken();
    const second = generateRefreshToken();

    expect(first.token).not.toBe(second.token);
    expect(first.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(first.tokenHash).toBe(hashRefreshToken(first.token));
    expect(first.tokenHash).not.toContain(first.token);
    expect(first.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });
});

describe('pagination', () => {
  it('builds page meta including empty result', () => {
    expect(buildPageMeta(0, 1, 20)).toEqual({ page: 1, limit: 20, total: 0, totalPages: 0 });
    expect(buildPageMeta(41, 2, 20)).toEqual({ page: 2, limit: 20, total: 41, totalPages: 3 });
  });
});
