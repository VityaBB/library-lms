import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { Client } from 'pg';

export const BASE_URL = (process.env.E2E_BASE_URL ?? 'http://localhost:8080').replace(/\/$/, '');
export const API_URL = `${BASE_URL}/api`;
export const DATABASE_URL =
  process.env.E2E_DATABASE_URL ??
  'postgresql://library_app:change_me_postgres_password@127.0.0.1:5432/library';
export const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'admin@library.local';
export const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'bubich1234';
export const READER_PASSWORD = 'ReaderPass123';

export interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
  };
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  token?: string;
  body?: unknown;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${API_URL}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!response.ok) {
    let payload: ApiErrorPayload | undefined;
    try {
      payload = (await response.json()) as ApiErrorPayload;
    } catch {
      payload = undefined;
    }
    throw new ApiClientError(
      response.status,
      payload?.error?.message ?? `HTTP ${response.status} for ${path}`,
      payload?.error?.code,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export interface ApiUser {
  id: string;
  email: string;
  fullName: string;
  role: 'reader' | 'admin';
  isActive: boolean;
}

export interface ApiAuthor {
  id: string;
  firstName: string;
  lastName: string;
}

export interface ApiGenre {
  id: string;
  name: string;
}

export interface ApiBook {
  id: string;
  title: string;
  isbn: string | null;
  availableCopies: number;
  totalCopies: number;
}

export interface ApiCopy {
  id: string;
  bookId: string;
  inventoryNumber: string;
  status: 'available' | 'loaned' | 'written_off';
  condition: 'new' | 'good' | 'fair' | 'poor';
}

export interface ApiLoan {
  id: string;
  copyId: string;
  readerId: string;
  status: 'active' | 'returned';
  isOverdue: boolean;
  renewedCount: 0 | 1;
  dueAt: string;
  returnedAt: string | null;
  book: { id: string; title: string };
  copy: { id: string; inventoryNumber: string };
  reader: { id: string; fullName: string; email: string };
}

export interface ApiReservation {
  id: string;
  bookId: string;
  status: 'active' | 'fulfilled' | 'cancelled' | 'expired';
  readyForPickup: boolean;
  book: { id: string; title: string };
}

interface DataResponse<T> {
  data: T;
}

interface ListResponse<T> {
  data: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ApiSession {
  token: string;
  user: ApiUser;
}

export async function loginViaApi(email: string, password: string): Promise<ApiSession> {
  const response = await apiRequest<DataResponse<{ accessToken: string; user: ApiUser }>>(
    '/auth/login',
    {
      method: 'POST',
      body: { email, password },
    },
  );
  return { token: response.data.accessToken, user: response.data.user };
}

const ADMIN_SESSION_PATH = path.resolve(process.cwd(), 'test-results', '.admin-session.json');

/**
 * Токен начального администратора создаётся один раз в globalSetup (чтобы не расходовать
 * лимит login 10/15 мин на один email) и переиспользуется API-хелперами всех тестов.
 */
export async function getAdminToken(): Promise<string> {
  try {
    const raw = await readFile(ADMIN_SESSION_PATH, 'utf8');
    const parsed = JSON.parse(raw) as { token?: unknown };
    if (typeof parsed.token === 'string' && parsed.token.length > 0) {
      return parsed.token;
    }
  } catch {
    // fallback ниже
  }
  const session = await loginViaApi(ADMIN_EMAIL, ADMIN_PASSWORD);
  return session.token;
}

export function uniqueSuffix(): string {
  return `${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
}

export async function createGenre(token: string, name: string): Promise<ApiGenre> {
  const response = await apiRequest<DataResponse<ApiGenre>>('/genres', {
    method: 'POST',
    token,
    body: { name },
  });
  return response.data;
}

export async function createAuthor(
  token: string,
  input: { firstName: string; lastName: string; birthYear?: number; bio?: string },
): Promise<ApiAuthor> {
  const response = await apiRequest<DataResponse<ApiAuthor>>('/authors', {
    method: 'POST',
    token,
    body: input,
  });
  return response.data;
}

export async function createBook(
  token: string,
  input: {
    title: string;
    authorIds: string[];
    genreId?: string;
    publicationYear?: number;
    publisher?: string;
    isbn?: string;
  },
): Promise<ApiBook> {
  const response = await apiRequest<DataResponse<ApiBook>>('/books', {
    method: 'POST',
    token,
    body: input,
  });
  return response.data;
}

export async function addCopy(
  token: string,
  bookId: string,
  input: { inventoryNumber: string; condition?: 'new' | 'good' | 'fair' | 'poor' },
): Promise<ApiCopy> {
  const response = await apiRequest<DataResponse<ApiCopy>>(`/books/${bookId}/copies`, {
    method: 'POST',
    token,
    body: input,
  });
  return response.data;
}

export async function createUserWithRole(
  token: string,
  role: 'reader' | 'admin',
  input: { fullName: string; email: string; password?: string },
): Promise<ApiUser> {
  const response = await apiRequest<DataResponse<ApiUser>>('/users', {
    method: 'POST',
    token,
    body: {
      fullName: input.fullName,
      email: input.email,
      password: input.password ?? READER_PASSWORD,
      role,
    },
  });
  return response.data;
}

export async function createReader(
  token: string,
  input: { fullName: string; email: string; password?: string },
): Promise<ApiUser> {
  return createUserWithRole(token, 'reader', input);
}

export async function createAdmin(
  token: string,
  input: { fullName: string; email: string; password?: string },
): Promise<ApiUser> {
  return createUserWithRole(token, 'admin', input);
}

export async function issueLoan(
  token: string,
  input: { copyId: string; readerId: string; dueAt?: string },
): Promise<ApiLoan> {
  const response = await apiRequest<DataResponse<ApiLoan>>('/loans', {
    method: 'POST',
    token,
    body: input,
  });
  return response.data;
}

export async function returnLoan(token: string, loanId: string): Promise<ApiLoan> {
  const response = await apiRequest<DataResponse<ApiLoan>>(`/loans/${loanId}/return`, {
    method: 'POST',
    token,
  });
  return response.data;
}

export async function getBook(token: string | undefined, bookId: string): Promise<ApiBook> {
  const response = await apiRequest<DataResponse<ApiBook>>(`/books/${bookId}`, { token });
  return response.data;
}

export async function listBookCopies(token: string, bookId: string): Promise<ApiCopy[]> {
  const response = await apiRequest<DataResponse<ApiCopy[]>>(`/books/${bookId}/copies`, { token });
  return response.data;
}

export async function findBookByTitle(title: string): Promise<ApiBook | undefined> {
  const response = await apiRequest<ListResponse<ApiBook>>(
    `/books?q=${encodeURIComponent(title)}&limit=50`,
  );
  return response.data.find((book) => book.title === title);
}

export async function createReservationViaApi(
  token: string,
  bookId: string,
): Promise<ApiReservation> {
  const response = await apiRequest<DataResponse<ApiReservation>>('/reservations', {
    method: 'POST',
    token,
    body: { bookId },
  });
  return response.data;
}

/**
 * Фикстура даты для просроченной выдачи: сдвигает issued_at/due_at в прошлое
 * (API намеренно не позволяет оформить выдачу задним числом).
 */
export async function makeLoanOverdue(loanId: string, daysOverdue = 30): Promise<void> {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      `UPDATE loans
          SET issued_at = now() - make_interval(days => $2 + 14),
              due_at = now() - make_interval(days => $2)
        WHERE id = $1`,
      [loanId, daysOverdue],
    );
  } finally {
    await client.end();
  }
}

export async function loginUi(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
}

export async function loginAsAdminUi(
  page: Page,
  email: string = ADMIN_EMAIL,
  password: string = ADMIN_PASSWORD,
): Promise<void> {
  await loginUi(page, email, password);
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading', { name: 'Дашборд' })).toBeVisible();
}

export async function logoutUi(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Выйти' }).click();
  await expect(page.getByRole('link', { name: 'Войти', exact: true })).toBeVisible();
}
