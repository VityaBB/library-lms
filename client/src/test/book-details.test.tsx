import { http, HttpResponse } from 'msw';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockAuthenticated } from './authMocks';
import { makeBook, makePageMeta, makeReservation, testReader } from './fixtures';
import { server } from './msw/server';
import { renderApp } from './renderApp';

const bookWithoutCopies = makeBook({
  id: 'book-1',
  title: 'Война и мир',
  availableCopies: 0,
  totalCopies: 1,
});

describe('BookDetailsPage', () => {
  it('shows book details and redirects a guest to login when clicking reserve', async () => {
    server.use(http.get('/api/books/book-1', () => HttpResponse.json({ data: bookWithoutCopies })));

    const { user, router } = renderApp('/books/book-1');

    expect(await screen.findByRole('heading', { name: 'Война и мир' })).toBeInTheDocument();
    expect(screen.getByText('Толстой Лев')).toBeInTheDocument();
    expect(screen.getByText('Нет в наличии')).toBeInTheDocument();
    expect(screen.getByText('Роман-эпопея Льва Толстого.')).toBeInTheDocument();

    const reserveButton = await screen.findByRole('button', { name: 'Забронировать' });
    await user.click(reserveButton);

    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
    expect(router.state.location.search).toContain('from=%2Fbooks%2Fbook-1');
  });

  it('allows a reader to reserve a book without available copies', async () => {
    let reservation = null as ReturnType<typeof makeReservation> | null;
    let postCalls = 0;

    mockAuthenticated(testReader);
    server.use(
      http.get('/api/books/book-1', () => HttpResponse.json({ data: bookWithoutCopies })),
      http.get('/api/loans/my', () => HttpResponse.json({ data: [], meta: makePageMeta(0) })),
      http.get('/api/reservations/my', () => {
        const data = reservation ? [reservation] : [];
        return HttpResponse.json({ data, meta: makePageMeta(data.length) });
      }),
      http.post('/api/reservations', async ({ request }) => {
        postCalls += 1;
        const body = (await request.json()) as { bookId: string };
        reservation = makeReservation({
          id: 'reservation-1',
          bookId: body.bookId,
          status: 'active',
          readyForPickup: false,
        });
        return HttpResponse.json({ data: reservation }, { status: 201 });
      }),
    );

    const { user } = renderApp('/books/book-1');
    expect(await screen.findByRole('heading', { name: 'Война и мир' })).toBeInTheDocument();

    const reserveButton = await screen.findByRole('button', { name: 'Забронировать' });
    await user.click(reserveButton);

    await waitFor(() => {
      expect(postCalls).toBe(1);
    });
    expect(
      await screen.findByText('Книга забронирована. Срок брони — 7 дней.'),
    ).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Отменить бронь' })).toBeInTheDocument();
    expect(screen.getByText('Вы в очереди на книгу')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Забронировать' })).not.toBeInTheDocument();
  });

  it('cancels an active reservation after confirmation', async () => {
    let reservations = [
      makeReservation({
        id: 'reservation-1',
        bookId: 'book-1',
        status: 'active',
        readyForPickup: false,
      }),
    ];
    let deletedId: string | null = null;

    mockAuthenticated(testReader);
    server.use(
      http.get('/api/books/book-1', () => HttpResponse.json({ data: bookWithoutCopies })),
      http.get('/api/loans/my', () => HttpResponse.json({ data: [], meta: makePageMeta(0) })),
      http.get('/api/reservations/my', () =>
        HttpResponse.json({ data: reservations, meta: makePageMeta(reservations.length) }),
      ),
      http.delete('/api/reservations/:id', ({ params }) => {
        deletedId = String(params.id);
        reservations = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const { user } = renderApp('/books/book-1');
    expect(await screen.findByRole('heading', { name: 'Война и мир' })).toBeInTheDocument();

    const cancelButton = await screen.findByRole('button', { name: 'Отменить бронь' });
    await user.click(cancelButton);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Отменить бронь?' })).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Бронь на книгу «Война и мир» будет отменена/),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Отменить бронь' }));

    await waitFor(() => {
      expect(deletedId).toBe('reservation-1');
    });
    expect(await screen.findByText('Бронь отменена')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Отменить бронь' })).not.toBeInTheDocument();
    });
    expect(await screen.findByRole('button', { name: 'Забронировать' })).toBeInTheDocument();
  });
});
