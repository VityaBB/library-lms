import { http, HttpResponse } from 'msw';
import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockAuthenticated } from './authMocks';
import {
  makeBookSummary,
  makeCopySummary,
  makeLoan,
  makePageMeta,
  makeUserSummary,
  testAdmin,
} from './fixtures';
import { server } from './msw/server';
import { renderApp } from './renderApp';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('AdminDashboardPage', () => {
  it('shows summary metrics, overdue loans and admin navigation', async () => {
    const overdueLoan = makeLoan({
      id: 'loan-overdue',
      status: 'active',
      isOverdue: true,
      dueAt: new Date(Date.now() - 3 * DAY_MS).toISOString(),
      book: makeBookSummary({ id: 'book-1', title: 'Война и мир' }),
      copy: makeCopySummary({ id: 'copy-1', inventoryNumber: 'INV-001' }),
      reader: makeUserSummary({
        id: 'user-2',
        fullName: 'Пётр Читатель',
        email: 'petr@example.com',
      }),
    });
    const loanRequests: URL[] = [];

    mockAuthenticated(testAdmin);
    server.use(
      http.get('/api/reports/summary', () =>
        HttpResponse.json({
          data: {
            books: 120,
            copies: 340,
            availableCopies: 210,
            readers: 45,
            activeLoans: 18,
            overdueLoans: 3,
            activeReservations: 7,
            returnedThisMonth: 26,
          },
        }),
      ),
      http.get('/api/loans', ({ request }) => {
        const url = new URL(request.url);
        loanRequests.push(url);
        return HttpResponse.json({
          data: [overdueLoan],
          meta: makePageMeta(1, { limit: 5 }),
        });
      }),
    );

    const { router } = renderApp('/admin');

    expect(await screen.findByRole('heading', { name: 'Дашборд' })).toBeInTheDocument();
    expect(await screen.findByRole('article', { name: 'Книги' })).toHaveTextContent('120');
    expect(screen.getByRole('article', { name: 'Экземпляры' })).toHaveTextContent('340');
    expect(screen.getByRole('article', { name: 'Доступные экземпляры' })).toHaveTextContent('210');
    expect(screen.getByRole('article', { name: 'Читатели' })).toHaveTextContent('45');
    expect(screen.getByRole('article', { name: 'Активные выдачи' })).toHaveTextContent('18');
    expect(screen.getByRole('article', { name: 'Просроченные выдачи' })).toHaveTextContent('3');
    expect(screen.getByRole('article', { name: 'Активные брони' })).toHaveTextContent('7');
    expect(screen.getByRole('article', { name: 'Возвраты за месяц' })).toHaveTextContent('26');

    expect(loanRequests.some((url) => url.searchParams.get('status') === 'overdue')).toBe(true);
    expect(await screen.findByText('Война и мир')).toBeInTheDocument();
    expect(screen.getByText('INV-001')).toBeInTheDocument();
    expect(screen.getByText('Пётр Читатель')).toBeInTheDocument();
    expect(screen.getByText(/Просрочено на \d+ дн\./)).toBeInTheDocument();

    expect(screen.getByRole('link', { name: /Все выдачи/ })).toHaveAttribute(
      'href',
      '/admin/loans?status=overdue',
    );
    expect(screen.getByRole('link', { name: 'Книги' })).toHaveAttribute('href', '/admin/books');
    expect(screen.getByRole('link', { name: 'Авторы' })).toHaveAttribute('href', '/admin/authors');
    expect(screen.getByRole('link', { name: 'Жанры' })).toHaveAttribute('href', '/admin/genres');
    expect(screen.getByRole('link', { name: 'Читатели' })).toHaveAttribute(
      'href',
      '/admin/readers',
    );
    expect(screen.getByRole('link', { name: 'Выдачи' })).toHaveAttribute('href', '/admin/loans');
    expect(screen.getByRole('link', { name: 'Брони' })).toHaveAttribute(
      'href',
      '/admin/reservations',
    );
    expect(router.state.location.pathname).toBe('/admin');
  });

  it('shows an empty overdue message when there are no overdue loans', async () => {
    mockAuthenticated(testAdmin);
    server.use(
      http.get('/api/reports/summary', () =>
        HttpResponse.json({
          data: {
            books: 0,
            copies: 0,
            availableCopies: 0,
            readers: 1,
            activeLoans: 2,
            overdueLoans: 62, // проверяем, что значение выводится как есть
            activeReservations: 0,
            returnedThisMonth: 0,
          },
        }),
      ),
      http.get('/api/loans', () =>
        HttpResponse.json({ data: [], meta: makePageMeta(0, { limit: 5 }) }),
      ),
    );

    renderApp('/admin');
    const overdueCard = await screen.findByRole('article', { name: 'Просроченные выдачи' });
    expect(within(overdueCard).getByText('62')).toBeInTheDocument();
    expect(await screen.findByText('Просроченных выдач нет.')).toBeInTheDocument();
  });
});
