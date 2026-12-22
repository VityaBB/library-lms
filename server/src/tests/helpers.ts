import { randomUUID } from 'node:crypto';
import type { Express } from 'express';
import request from 'supertest';
import { expect } from 'vitest';
import { pool, query } from '../db/pool.js';
import type { CopyCondition, CopyStatus, LoanStatus, ReservationStatus } from '../shared/dto.js';
import { hashPassword } from '../shared/password.js';
import type { PublicUser, UserRole } from '../shared/user.js';

export const DEFAULT_PASSWORD = 'Reader12345';

export interface ErrorPayload {
  error: {
    code: string;
    message: string;
    details: Array<{ path: string; message: string }>;
    requestId: string;
  };
}

export interface AuthResponseBody {
  data: {
    accessToken: string;
    user: PublicUser;
  };
}

export interface UserResponseBody {
  data: PublicUser;
}

export interface AccessTokenResponseBody {
  data: {
    accessToken: string;
  };
}

export function bodyAs<T>(response: request.Response): T {
  return response.body as T;
}

export function expectApiError(
  response: request.Response,
  status: number,
  code: string,
): ErrorPayload {
  const body = bodyAs<ErrorPayload>(response);
  expect(response.status).toBe(status);
  expect(body.error).toMatchObject({ code });
  expect(Array.isArray(body.error.details)).toBe(true);
  expect(body.error.message).toBeTypeOf('string');
  expect(body.error.requestId).toBeTypeOf('string');
  return body;
}

export function getSetCookies(response: request.Response): string[] {
  const raw: unknown = response.headers['set-cookie'];
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item));
  }
  if (typeof raw === 'string') {
    return [raw];
  }
  return [];
}

export function findRefreshSetCookie(response: request.Response): string | undefined {
  return getSetCookies(response).find((cookie) => cookie.startsWith('refresh_token='));
}

export function getRefreshCookiePair(response: request.Response): string {
  const raw = findRefreshSetCookie(response);
  if (!raw) {
    return '';
  }
  return raw.split(';')[0] ?? '';
}

export function getRefreshTokenValue(response: request.Response): string {
  const pair = getRefreshCookiePair(response);
  return pair.startsWith('refresh_token=') ? pair.slice('refresh_token='.length) : '';
}

export interface TestUser {
  id: string;
  email: string;
  password: string;
  role: UserRole;
  fullName: string;
}

const passwordHashCache = new Map<string, Promise<string>>();

function getCachedPasswordHash(password: string): Promise<string> {
  let cached = passwordHashCache.get(password);
  if (!cached) {
    cached = hashPassword(password);
    passwordHashCache.set(password, cached);
  }
  return cached;
}

export async function createUser(
  overrides: {
    email?: string;
    password?: string;
    role?: UserRole;
    fullName?: string;
    isActive?: boolean;
  } = {},
): Promise<TestUser> {
  const email = (overrides.email ?? `user-${randomUUID()}@example.com`).trim().toLowerCase();
  const password = overrides.password ?? DEFAULT_PASSWORD;
  const role: UserRole = overrides.role ?? 'reader';
  const fullName = overrides.fullName ?? 'Тестовый Пользователь';
  const isActive = overrides.isActive ?? true;
  const passwordHash = await getCachedPasswordHash(password);

  const result = await query<{ id: string }>(
    pool,
    `INSERT INTO users (email, password_hash, full_name, role, is_active)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [email, passwordHash, fullName, role, isActive],
  );

  const row = result.rows[0];
  if (!row) {
    throw new Error('Не удалось создать тестового пользователя');
  }

  return { id: row.id, email, password, role, fullName };
}

export interface LoginResult {
  accessToken: string;
  refreshCookiePair: string;
  refreshToken: string;
  user: PublicUser;
}

export async function loginAs(app: Express, email: string, password: string): Promise<LoginResult> {
  const response = await request(app).post('/api/auth/login').send({ email, password });

  if (response.status !== 200) {
    throw new Error(
      `Ожидался статус 200 при входе ${email}, получен ${response.status}: ${JSON.stringify(response.body)}`,
    );
  }

  const body = bodyAs<AuthResponseBody>(response);

  return {
    accessToken: body.data.accessToken,
    refreshCookiePair: getRefreshCookiePair(response),
    refreshToken: getRefreshTokenValue(response),
    user: body.data.user,
  };
}

export function bearer(token: string): string {
  return `Bearer ${token}`;
}

export interface Actor {
  user: TestUser;
  accessToken: string;
  refreshCookiePair: string;
}

export async function createActor(
  app: Express,
  options: { role?: UserRole; email?: string; fullName?: string; password?: string } = {},
): Promise<Actor> {
  const user = await createUser(options);
  const login = await loginAs(app, user.email, user.password);
  return {
    user,
    accessToken: login.accessToken,
    refreshCookiePair: login.refreshCookiePair,
  };
}

export async function createAuthor(
  overrides: {
    firstName?: string;
    lastName?: string;
    bio?: string | null;
    birthYear?: number | null;
  } = {},
): Promise<{ id: string; firstName: string; lastName: string }> {
  const firstName = overrides.firstName ?? 'Тест';
  const lastName = overrides.lastName ?? `Автор-${randomUUID().slice(0, 8)}`;
  const result = await query<{ id: string }>(
    pool,
    `INSERT INTO authors (first_name, last_name, bio, birth_year)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [firstName, lastName, overrides.bio ?? null, overrides.birthYear ?? null],
  );
  const id = result.rows[0]?.id;
  if (!id) {
    throw new Error('Не удалось создать тестового автора');
  }
  return { id, firstName, lastName };
}

export async function createGenre(
  overrides: { name?: string } = {},
): Promise<{ id: string; name: string }> {
  const name = overrides.name ?? `Жанр-${randomUUID().slice(0, 8)}`;
  const result = await query<{ id: string }>(
    pool,
    'INSERT INTO genres (name) VALUES ($1) RETURNING id',
    [name],
  );
  const id = result.rows[0]?.id;
  if (!id) {
    throw new Error('Не удалось создать тестовый жанр');
  }
  return { id, name };
}

export interface TestBook {
  id: string;
  title: string;
  isbn: string | null;
}

export async function createBook(
  overrides: {
    title?: string;
    isbn?: string | null;
    description?: string | null;
    publicationYear?: number | null;
    publisher?: string | null;
    genreId?: string | null;
    coverUrl?: string | null;
    authorIds?: string[];
  } = {},
): Promise<TestBook> {
  const title = overrides.title ?? `Книга ${randomUUID().slice(0, 8)}`;
  const isbn = overrides.isbn ?? null;
  const result = await query<{ id: string }>(
    pool,
    `INSERT INTO books (title, isbn, description, publication_year, publisher, genre_id, cover_url)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [
      title,
      isbn,
      overrides.description ?? null,
      overrides.publicationYear ?? null,
      overrides.publisher ?? null,
      overrides.genreId ?? null,
      overrides.coverUrl ?? null,
    ],
  );
  const id = result.rows[0]?.id;
  if (!id) {
    throw new Error('Не удалось создать тестовую книгу');
  }

  for (const authorId of overrides.authorIds ?? []) {
    await query(pool, 'INSERT INTO book_authors (book_id, author_id) VALUES ($1, $2)', [
      id,
      authorId,
    ]);
  }

  return { id, title, isbn };
}

export interface TestCopy {
  id: string;
  bookId: string;
  inventoryNumber: string;
  status: CopyStatus;
}

export async function createCopy(overrides: {
  bookId: string;
  inventoryNumber?: string;
  status?: CopyStatus;
  condition?: CopyCondition;
}): Promise<TestCopy> {
  const inventoryNumber =
    overrides.inventoryNumber ?? `INV-${randomUUID().slice(0, 8).toUpperCase()}`;
  const status: CopyStatus = overrides.status ?? 'available';
  const condition: CopyCondition = overrides.condition ?? 'good';
  const result = await query<{ id: string }>(
    pool,
    `INSERT INTO book_copies (book_id, inventory_number, status, condition)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [overrides.bookId, inventoryNumber, status, condition],
  );
  const id = result.rows[0]?.id;
  if (!id) {
    throw new Error('Не удалось создать тестовый экземпляр');
  }
  return { id, bookId: overrides.bookId, inventoryNumber, status };
}

const DAY_MS = 24 * 60 * 60 * 1000;

export async function createLoanDirect(overrides: {
  copyId: string;
  readerId: string;
  issuedBy: string;
  status?: LoanStatus;
  issuedAt?: Date;
  dueAt?: Date;
  returnedAt?: Date | null;
  renewedCount?: 0 | 1;
}): Promise<{ id: string; issuedAt: Date; dueAt: Date }> {
  const issuedAt = overrides.issuedAt ?? new Date();
  const dueAt = overrides.dueAt ?? new Date(issuedAt.getTime() + 14 * DAY_MS);
  const status: LoanStatus = overrides.status ?? 'active';
  const returnedAt: Date | null =
    status === 'returned' ? (overrides.returnedAt ?? new Date()) : null;
  const renewedCount = overrides.renewedCount ?? 0;

  const result = await query<{ id: string }>(
    pool,
    `INSERT INTO loans (copy_id, reader_id, issued_by, issued_at, due_at, returned_at, renewed_count, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      overrides.copyId,
      overrides.readerId,
      overrides.issuedBy,
      issuedAt,
      dueAt,
      returnedAt,
      renewedCount,
      status,
    ],
  );
  const id = result.rows[0]?.id;
  if (!id) {
    throw new Error('Не удалось создать тестовую выдачу');
  }
  return { id, issuedAt, dueAt };
}

export async function createReservationDirect(overrides: {
  bookId: string;
  readerId: string;
  status?: ReservationStatus;
  createdAt?: Date;
  expiresAt?: Date;
}): Promise<{ id: string }> {
  const createdAt = overrides.createdAt ?? new Date();
  const expiresAt = overrides.expiresAt ?? new Date(createdAt.getTime() + 7 * DAY_MS);
  const status: ReservationStatus = overrides.status ?? 'active';
  const result = await query<{ id: string }>(
    pool,
    `INSERT INTO reservations (book_id, reader_id, status, created_at, expires_at)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [overrides.bookId, overrides.readerId, status, createdAt, expiresAt],
  );
  const id = result.rows[0]?.id;
  if (!id) {
    throw new Error('Не удалось создать тестовую бронь');
  }
  return { id };
}
