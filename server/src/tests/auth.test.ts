import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { pool, query } from '../db/pool.js';
import { hashRefreshToken, verifyAccessToken } from '../shared/tokens.js';
import {
  bearer,
  bodyAs,
  createUser,
  DEFAULT_PASSWORD,
  findRefreshSetCookie,
  getRefreshCookiePair,
  getRefreshTokenValue,
  loginAs,
  type AccessTokenResponseBody,
  type AuthResponseBody,
  type ErrorPayload,
  type UserResponseBody,
} from './helpers.js';

const app = createApp();

type UserDbRow = {
  id: string;
  email: string;
  password_hash: string;
  role: string;
  is_active: boolean;
};

type RefreshTokenDbRow = {
  user_id: string;
  token_hash: string;
  revoked_at: Date | null;
  expires_at: Date;
};

describe('POST /api/auth/register', () => {
  it('creates a reader with normalized email and argon2id password hash', async () => {
    const response = await request(app).post('/api/auth/register').send({
      email: 'New.Reader@Example.com',
      password: 'Reader12345',
      fullName: '  Новый Читатель  ',
      phone: '+375291112233',
    });

    expect(response.status).toBe(201);
    const body = bodyAs<UserResponseBody>(response);
    expect(body.data).toMatchObject({
      email: 'new.reader@example.com',
      fullName: 'Новый Читатель',
      phone: '+375291112233',
      role: 'reader',
      isActive: true,
    });
    expect(body.data).not.toHaveProperty('password');
    expect(body.data).not.toHaveProperty('password_hash');
    expect(findRefreshSetCookie(response)).toBeUndefined();

    const usersResult = await query<UserDbRow>(
      pool,
      'SELECT email, password_hash, role, is_active FROM users WHERE email = $1',
      ['new.reader@example.com'],
    );
    const row = usersResult.rows[0];
    if (!row) {
      throw new Error('Пользователь не найден после регистрации');
    }
    expect(row.password_hash.startsWith('$argon2id$')).toBe(true);
    expect(row.password_hash).not.toContain('Reader12345');
    expect(row.role).toBe('reader');
    expect(row.is_active).toBe(true);
  });

  it('rejects a duplicate email case-insensitively with 409 EMAIL_ALREADY_EXISTS', async () => {
    const payload = {
      email: 'dup@example.com',
      password: 'Reader12345',
      fullName: 'Первый Читатель',
    };

    await request(app).post('/api/auth/register').send(payload).expect(201);
    const duplicate = await request(app)
      .post('/api/auth/register')
      .send({ ...payload, email: 'DUP@Example.com' });
    const body = bodyAs<ErrorPayload>(duplicate);

    expect(duplicate.status).toBe(409);
    expect(body.error).toMatchObject({ code: 'EMAIL_ALREADY_EXISTS', details: [] });
    expect(body.error.message).toContain('email');
    expect(body.error.requestId).toBeTypeOf('string');

    const countResult = await query<{ count: string }>(
      pool,
      "SELECT COUNT(*)::text AS count FROM users WHERE email = 'dup@example.com'",
    );
    expect(countResult.rows[0]?.count).toBe('1');
  });

  it('rejects weak password, invalid phone and unknown fields with 400 VALIDATION_ERROR', async () => {
    const weak = await request(app).post('/api/auth/register').send({
      email: 'weak@example.com',
      password: 'short',
      fullName: 'Слабый Пароль',
    });
    const weakBody = bodyAs<ErrorPayload>(weak);
    expect(weak.status).toBe(400);
    expect(weakBody.error.code).toBe('VALIDATION_ERROR');
    expect(weakBody.error.details.some((issue) => issue.path === 'password')).toBe(true);

    const badPhone = await request(app).post('/api/auth/register').send({
      email: 'phone@example.com',
      password: 'Reader12345',
      fullName: 'Плохой Телефон',
      phone: '12',
    });
    const badPhoneBody = bodyAs<ErrorPayload>(badPhone);
    expect(badPhone.status).toBe(400);
    expect(badPhoneBody.error.code).toBe('VALIDATION_ERROR');
    expect(badPhoneBody.error.details.some((issue) => issue.path === 'phone')).toBe(true);

    const escalation = await request(app).post('/api/auth/register').send({
      email: 'escalation@example.com',
      password: 'Reader12345',
      fullName: 'Попытка Эскалации',
      role: 'admin',
    });
    const escalationBody = bodyAs<ErrorPayload>(escalation);
    expect(escalation.status).toBe(400);
    expect(escalationBody.error.code).toBe('VALIDATION_ERROR');
    expect(escalationBody.error.details.length).toBeGreaterThan(0);

    const countResult = await query<{ count: string }>(
      pool,
      'SELECT COUNT(*)::text AS count FROM users',
    );
    expect(countResult.rows[0]?.count).toBe('0');
  });
});

describe('POST /api/auth/login', () => {
  it('returns access token, sets httpOnly refresh cookie and stores only the token hash', async () => {
    const user = await createUser({
      email: 'login@example.com',
      password: DEFAULT_PASSWORD,
      fullName: 'Иван Читатель',
    });

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'LOGIN@example.com', password: DEFAULT_PASSWORD });

    expect(response.status).toBe(200);
    const body = bodyAs<AuthResponseBody>(response);
    expect(verifyAccessToken(body.data.accessToken)).toEqual({ sub: user.id, role: 'reader' });
    expect(body.data.user).toMatchObject({
      id: user.id,
      email: 'login@example.com',
      role: 'reader',
    });
    expect(body.data.user).not.toHaveProperty('password_hash');

    const rawCookie = findRefreshSetCookie(response);
    expect(rawCookie).toBeDefined();
    expect(rawCookie).toContain('HttpOnly');
    expect(rawCookie).toContain('Path=/api/auth');
    expect(rawCookie).toContain('SameSite=Lax');
    expect(rawCookie).toContain('Max-Age=604800');
    expect(rawCookie?.startsWith('refresh_token=')).toBe(true);

    const refreshToken = getRefreshTokenValue(response);
    expect(refreshToken.length).toBeGreaterThanOrEqual(40);

    const tokensResult = await query<RefreshTokenDbRow>(
      pool,
      'SELECT user_id, token_hash, revoked_at, expires_at FROM refresh_tokens',
    );
    expect(tokensResult.rows).toHaveLength(1);
    const tokenRow = tokensResult.rows[0];
    expect(tokenRow?.user_id).toBe(user.id);
    expect(tokenRow?.token_hash).toBe(hashRefreshToken(refreshToken));
    expect(tokenRow?.token_hash).not.toBe(refreshToken);
    expect(tokenRow?.revoked_at).toBeNull();

    const me = await request(app)
      .get('/api/users/me')
      .set('Authorization', bearer(body.data.accessToken));
    expect(me.status).toBe(200);
    expect(bodyAs<UserResponseBody>(me).data.id).toBe(user.id);
  });

  it('sets Secure cookie flag when the request is HTTPS behind a trusted proxy', async () => {
    await createUser({ email: 'secure@example.com', password: DEFAULT_PASSWORD });

    const response = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-Proto', 'https')
      .send({ email: 'secure@example.com', password: DEFAULT_PASSWORD });

    expect(response.status).toBe(200);
    expect(findRefreshSetCookie(response)).toContain('Secure');
  });

  it('rejects wrong password and unknown email with unified 401 UNAUTHORIZED', async () => {
    await createUser({ email: 'known@example.com', password: DEFAULT_PASSWORD });

    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'known@example.com', password: 'WrongPass123' });
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'unknown@example.com', password: DEFAULT_PASSWORD });

    for (const response of [wrongPassword, unknownEmail]) {
      expect(response.status).toBe(401);
      const body = bodyAs<ErrorPayload>(response);
      expect(body.error).toMatchObject({
        code: 'UNAUTHORIZED',
        message: 'Неверный email или пароль',
        details: [],
      });
      expect(findRefreshSetCookie(response)).toBeUndefined();
    }

    const tokensResult = await query<{ count: string }>(
      pool,
      'SELECT COUNT(*)::text AS count FROM refresh_tokens',
    );
    expect(tokensResult.rows[0]?.count).toBe('0');
  });

  it('rejects a blocked user with 403 USER_BLOCKED even with the correct password', async () => {
    await createUser({
      email: 'blocked@example.com',
      password: DEFAULT_PASSWORD,
      isActive: false,
    });

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'blocked@example.com', password: DEFAULT_PASSWORD });
    const body = bodyAs<ErrorPayload>(response);

    expect(response.status).toBe(403);
    expect(body.error).toMatchObject({ code: 'USER_BLOCKED', details: [] });
    expect(findRefreshSetCookie(response)).toBeUndefined();
  });

  it('returns 400 VALIDATION_ERROR for invalid login payload', async () => {
    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'not-an-email', password: '' });
    const body = bodyAs<ErrorPayload>(response);

    expect(response.status).toBe(400);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details.some((issue) => issue.path === 'email')).toBe(true);
    expect(body.error.details.some((issue) => issue.path === 'password')).toBe(true);
  });
});

describe('POST /api/auth/refresh', () => {
  it('rotates the refresh token and revokes all sessions when a revoked token is reused', async () => {
    await createUser({ email: 'refresh@example.com', password: DEFAULT_PASSWORD });

    const first = await loginAs(app, 'refresh@example.com', DEFAULT_PASSWORD);
    expect(first.refreshCookiePair).toMatch(/^refresh_token=/);

    const refreshResponse = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', first.refreshCookiePair);
    expect(refreshResponse.status).toBe(200);
    const refreshed = bodyAs<AccessTokenResponseBody>(refreshResponse);
    expect(verifyAccessToken(refreshed.data.accessToken).sub).toBe(first.user.id);

    const secondPair = getRefreshCookiePair(refreshResponse);
    const secondToken = getRefreshTokenValue(refreshResponse);
    expect(secondPair).not.toBe(first.refreshCookiePair);
    expect(secondToken).not.toBe(first.refreshToken);

    const oldHash = hashRefreshToken(first.refreshToken);
    const newHash = hashRefreshToken(secondToken);
    const rowsAfterRotation = await query<RefreshTokenDbRow>(
      pool,
      'SELECT user_id, token_hash, revoked_at, expires_at FROM refresh_tokens',
    );
    expect(rowsAfterRotation.rows).toHaveLength(2);
    const oldRow = rowsAfterRotation.rows.find((row) => row.token_hash === oldHash);
    const newRow = rowsAfterRotation.rows.find((row) => row.token_hash === newHash);
    expect(oldRow?.revoked_at).not.toBeNull();
    expect(newRow?.revoked_at).toBeNull();

    // Повторное использование старого (отозванного) токена.
    const reuseResponse = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', first.refreshCookiePair);
    expect(reuseResponse.status).toBe(401);
    expect(bodyAs<ErrorPayload>(reuseResponse).error).toMatchObject({ code: 'UNAUTHORIZED' });

    // Все сессии пользователя, включая новый токен, отозваны.
    const rowsAfterReuse = await query<RefreshTokenDbRow>(
      pool,
      'SELECT user_id, token_hash, revoked_at, expires_at FROM refresh_tokens',
    );
    expect(rowsAfterReuse.rows.every((row) => row.revoked_at !== null)).toBe(true);

    const newTokenAfterReuse = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', secondPair);
    expect(newTokenAfterReuse.status).toBe(401);
  });

  it('returns 401 without cookie or with an unknown token', async () => {
    const withoutCookie = await request(app).post('/api/auth/refresh');
    expect(withoutCookie.status).toBe(401);
    expect(bodyAs<ErrorPayload>(withoutCookie).error.code).toBe('UNAUTHORIZED');

    const unknownToken = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', 'refresh_token=unknown-token-value');
    expect(unknownToken.status).toBe(401);
    expect(bodyAs<ErrorPayload>(unknownToken).error.code).toBe('UNAUTHORIZED');
  });

  it('returns 403 USER_BLOCKED and revokes sessions if the user was blocked after login', async () => {
    const user = await createUser({
      email: 'blocked-refresh@example.com',
      password: DEFAULT_PASSWORD,
    });
    const login = await loginAs(app, user.email, user.password);

    await query(pool, 'UPDATE users SET is_active = FALSE WHERE id = $1', [user.id]);

    const response = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', login.refreshCookiePair);
    expect(response.status).toBe(403);
    expect(bodyAs<ErrorPayload>(response).error).toMatchObject({ code: 'USER_BLOCKED' });

    const tokensResult = await query<RefreshTokenDbRow>(
      pool,
      'SELECT user_id, token_hash, revoked_at, expires_at FROM refresh_tokens WHERE user_id = $1',
      [user.id],
    );
    expect(tokensResult.rows[0]?.revoked_at).not.toBeNull();
  });
});

describe('POST /api/auth/logout', () => {
  it('revokes the current refresh token, clears cookie and returns 204', async () => {
    const user = await createUser({ email: 'logout@example.com', password: DEFAULT_PASSWORD });
    const login = await loginAs(app, user.email, user.password);

    const response = await request(app)
      .post('/api/auth/logout')
      .set('Cookie', login.refreshCookiePair);

    expect(response.status).toBe(204);
    expect(response.text).toBe('');

    const clearingCookie = findRefreshSetCookie(response);
    expect(clearingCookie).toBeDefined();
    expect(clearingCookie).toContain('refresh_token=;');
    expect(clearingCookie).toContain('Path=/api/auth');

    const tokensResult = await query<RefreshTokenDbRow>(
      pool,
      'SELECT user_id, token_hash, revoked_at, expires_at FROM refresh_tokens WHERE user_id = $1',
      [user.id],
    );
    expect(tokensResult.rows[0]?.revoked_at).not.toBeNull();

    const refreshAfterLogout = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', login.refreshCookiePair);
    expect(refreshAfterLogout.status).toBe(401);

    // Выход без cookie идемпотентен.
    const logoutWithoutCookie = await request(app).post('/api/auth/logout');
    expect(logoutWithoutCookie.status).toBe(204);
  });
});

describe('access token authentication middleware', () => {
  it('rejects missing, malformed and tampered tokens with 401 UNAUTHORIZED', async () => {
    const user = await createUser({ email: 'auth@example.com', password: DEFAULT_PASSWORD });
    const login = await loginAs(app, user.email, user.password);

    const responses = await Promise.all([
      request(app).get('/api/users/me'),
      request(app).get('/api/users/me').set('Authorization', 'Basic abc'),
      request(app).get('/api/users/me').set('Authorization', 'Bearer not-a-jwt'),
      request(app)
        .get('/api/users/me')
        .set('Authorization', bearer(`${login.accessToken}x`)),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(401);
      expect(bodyAs<ErrorPayload>(response).error).toMatchObject({
        code: 'UNAUTHORIZED',
        details: [],
      });
    }
  });

  it('rejects an expired access token with 401 UNAUTHORIZED', async () => {
    const user = await createUser({ email: 'expired@example.com', password: DEFAULT_PASSWORD });
    const expiredToken = jwt.sign({ role: 'reader' }, env.JWT_ACCESS_SECRET, {
      subject: user.id,
      issuer: 'library-lms',
      audience: 'library-lms-client',
      expiresIn: -1,
    });

    const response = await request(app)
      .get('/api/users/me')
      .set('Authorization', bearer(expiredToken));
    expect(response.status).toBe(401);
    expect(bodyAs<ErrorPayload>(response).error.code).toBe('UNAUTHORIZED');
  });

  it('rejects the access token of a user blocked after login with 403 USER_BLOCKED', async () => {
    const user = await createUser({
      email: 'blocked-token@example.com',
      password: DEFAULT_PASSWORD,
    });
    const login = await loginAs(app, user.email, user.password);

    await query(pool, 'UPDATE users SET is_active = FALSE WHERE id = $1', [user.id]);

    const response = await request(app)
      .get('/api/users/me')
      .set('Authorization', bearer(login.accessToken));
    expect(response.status).toBe(403);
    expect(bodyAs<ErrorPayload>(response).error).toMatchObject({ code: 'USER_BLOCKED' });
  });
});
