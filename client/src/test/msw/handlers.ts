import { http, HttpResponse } from 'msw';
import type { ValidationIssue } from '../../types/api';

export function apiError(
  status: number,
  code: string,
  message: string,
  details: ValidationIssue[] = [],
) {
  return HttpResponse.json(
    { error: { code, message, details, requestId: 'test-request-id' } },
    { status },
  );
}

export const handlers = [
  http.post('/api/auth/refresh', () =>
    apiError(401, 'UNAUTHORIZED', 'Refresh-токен недействителен'),
  ),
  http.get('/api/books', () =>
    HttpResponse.json({
      data: [],
      meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
    }),
  ),
  http.get('/api/genres', () => HttpResponse.json({ data: [] })),
  http.get('/api/authors', () =>
    HttpResponse.json({
      data: [],
      meta: { page: 1, limit: 100, total: 0, totalPages: 0 },
    }),
  ),
];
