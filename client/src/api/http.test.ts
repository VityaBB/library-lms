import { delay, http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiError } from '../test/msw/handlers';
import { server } from '../test/msw/server';
import {
  ApiError,
  apiRequest,
  getAccessToken,
  setAccessToken,
  setAuthExpiredHandler,
  toQueryString,
} from './http';

afterEach(() => {
  setAccessToken(null);
  setAuthExpiredHandler(null);
});

describe('apiRequest token refresh', () => {
  it('refreshes the access token once for concurrent 401 responses and retries requests', async () => {
    setAccessToken('expired-token');
    let refreshCalls = 0;
    const authorizedTokens: string[] = [];

    server.use(
      http.get('/api/protected', ({ request }) => {
        const authorization = request.headers.get('authorization');
        if (authorization === 'Bearer fresh-token') {
          authorizedTokens.push(authorization);
          return HttpResponse.json({ ok: true });
        }
        return apiError(401, 'UNAUTHORIZED', 'Токен истёк');
      }),
      http.post('/api/auth/refresh', async () => {
        refreshCalls += 1;
        await delay(40);
        return HttpResponse.json({ data: { accessToken: 'fresh-token' } });
      }),
    );

    const [first, second] = await Promise.all([
      apiRequest<{ ok: boolean }>('/protected'),
      apiRequest<{ ok: boolean }>('/protected'),
    ]);

    expect(first).toEqual({ ok: true });
    expect(second).toEqual({ ok: true });
    expect(refreshCalls).toBe(1);
    expect(authorizedTokens).toEqual(['Bearer fresh-token', 'Bearer fresh-token']);
    expect(getAccessToken()).toBe('fresh-token');
  });

  it('notifies the auth-expired handler and throws the original 401 when refresh fails', async () => {
    setAccessToken('old-token');
    const expiredHandler = vi.fn();
    setAuthExpiredHandler(expiredHandler);

    server.use(
      http.get('/api/private', () => apiError(401, 'UNAUTHORIZED', 'Токен истёк')),
      http.post('/api/auth/refresh', () =>
        apiError(401, 'UNAUTHORIZED', 'Refresh-токен недействителен'),
      ),
    );

    let caught: unknown;
    try {
      await apiRequest('/private');
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiError);
    expect(caught).toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Токен истёк',
      requestId: 'test-request-id',
      details: [],
    });
    expect(expiredHandler).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBeNull();
  });
});

describe('apiRequest errors and responses', () => {
  it('normalizes domain errors with details', async () => {
    server.use(
      http.post('/api/books', () =>
        apiError(409, 'BOOK_ISBN_EXISTS', 'Книга с таким ISBN уже существует', [
          { path: 'isbn', message: 'Дубликат ISBN' },
        ]),
      ),
    );

    let caught: unknown;
    try {
      await apiRequest('/books', { method: 'POST', body: { title: 'Книга' } });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(ApiError);
    expect(caught).toMatchObject({
      status: 409,
      code: 'BOOK_ISBN_EXISTS',
      message: 'Книга с таким ISBN уже существует',
      details: [{ path: 'isbn', message: 'Дубликат ISBN' }],
    });
  });

  it('returns undefined for 204 No Content', async () => {
    server.use(http.delete('/api/copies/copy-1', () => new HttpResponse(null, { status: 204 })));

    await expect(apiRequest('/copies/copy-1', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('builds query strings skipping empty values', () => {
    expect(
      toQueryString({ q: 'война', page: 1, genreId: undefined, authorId: '', available: true }),
    ).toBe('?q=%D0%B2%D0%BE%D0%B9%D0%BD%D0%B0&page=1&available=true');
    expect(toQueryString({ q: undefined, page: null })).toBe('');
  });
});
