import { http, HttpResponse } from 'msw';
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockAuthenticated } from './authMocks';
import { testAdmin, testReader } from './fixtures';
import { server } from './msw/server';
import { renderApp } from './renderApp';

describe('route guards and role-based navigation', () => {
  it('redirects a guest from a protected route to login and returns after successful login', async () => {
    server.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json({ data: { accessToken: 'reader-token', user: testReader } }),
      ),
      http.get('/api/loans/my', () =>
        HttpResponse.json({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
      ),
    );

    const { user, router } = renderApp('/my/loans');
    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();
    expect(router.state.location.search).toContain('from=%2Fmy%2Floans');

    await user.type(screen.getByLabelText('Email'), 'reader@example.com');
    await user.type(screen.getByLabelText('Пароль'), 'Reader12345');
    await user.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await screen.findByRole('heading', { name: 'Мои выдачи' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/my/loans');
  });

  it('shows 403 for a reader on /admin and the admin dashboard for an admin', async () => {
    mockAuthenticated(testReader);
    const readerRender = renderApp('/admin');
    expect(await screen.findByRole('heading', { name: 'Доступ запрещён' })).toBeInTheDocument();
    expect(readerRender.router.state.location.pathname).toBe('/403');
    readerRender.unmount();

    mockAuthenticated(testAdmin);
    server.use(
      http.get('/api/reports/summary', () =>
        HttpResponse.json({
          data: {
            books: 10,
            copies: 20,
            availableCopies: 15,
            readers: 5,
            activeLoans: 3,
            overdueLoans: 1,
            activeReservations: 2,
            returnedThisMonth: 4,
          },
        }),
      ),
      http.get('/api/loans', () =>
        HttpResponse.json({ data: [], meta: { page: 1, limit: 5, total: 0, totalPages: 0 } }),
      ),
    );
    const adminRender = renderApp('/admin');
    expect(await screen.findByRole('heading', { name: 'Дашборд' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Панель' })).toBeInTheDocument();
    expect(adminRender.router.state.location.pathname).toBe('/admin');
  });

  it('shows reader navigation for an authenticated reader and logs out', async () => {
    let logoutCalls = 0;
    mockAuthenticated(testReader);
    server.use(
      http.post('/api/auth/logout', () => {
        logoutCalls += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const { user } = renderApp('/');
    expect(await screen.findByRole('heading', { name: 'Каталог книг' })).toBeInTheDocument();
    expect(await screen.findByText('Иван Читатель')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Мои выдачи' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Мои брони' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Профиль' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Панель' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Выйти' }));
    await waitFor(() => {
      expect(logoutCalls).toBe(1);
    });
    expect(await screen.findByRole('link', { name: 'Войти' })).toBeInTheDocument();
    expect(screen.queryByText('Иван Читатель')).not.toBeInTheDocument();
  });
});
