import { http, HttpResponse } from 'msw';
import type { User } from '../types/api';
import { server } from './msw/server';

/** Настраивает успешное восстановление сессии через refresh-cookie и GET /users/me. */
export function mockAuthenticated(user: User): void {
  server.use(
    http.post('/api/auth/refresh', () =>
      HttpResponse.json({ data: { accessToken: 'test-access-token' } }),
    ),
    http.get('/api/users/me', () => HttpResponse.json({ data: user })),
  );
}
