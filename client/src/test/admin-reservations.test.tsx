import { http, HttpResponse } from 'msw';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Reservation } from '../types/api';
import { mockAuthenticated } from './authMocks';
import {
  makeBookSummary,
  makePageMeta,
  makeReservation,
  makeUserSummary,
  testAdmin,
} from './fixtures';
import { server } from './msw/server';
import { renderApp } from './renderApp';

describe('AdminReservationsPage', () => {
  it('cancels an active reservation after confirmation and filters by status', async () => {
    let activeReservations: Reservation[] = [
      makeReservation({
        id: 'res-active',
        bookId: 'book-1',
        book: makeBookSummary({ id: 'book-1', title: 'Дюна' }),
        reader: makeUserSummary({
          id: 'user-2',
          fullName: 'Пётр Читатель',
          email: 'petr@example.com',
        }),
        status: 'active',
        readyForPickup: true,
      }),
    ];
    const historyReservations: Reservation[] = [
      makeReservation({
        id: 'res-history',
        bookId: 'book-2',
        book: makeBookSummary({ id: 'book-2', title: 'Солярис' }),
        status: 'fulfilled',
        readyForPickup: false,
        fulfilledLoanId: 'loan-9',
      }),
    ];
    const requests: URL[] = [];
    let deletedId: string | null = null;

    mockAuthenticated(testAdmin);
    server.use(
      http.get('/api/reservations', ({ request }) => {
        const url = new URL(request.url);
        requests.push(url);
        const status = url.searchParams.get('status');
        const data =
          status === 'active'
            ? activeReservations
            : status === 'fulfilled'
              ? historyReservations
              : [...activeReservations, ...historyReservations];
        return HttpResponse.json({ data, meta: makePageMeta(data.length) });
      }),
      http.delete('/api/reservations/:id', ({ params }) => {
        deletedId = String(params.id);
        activeReservations = activeReservations.filter(
          (reservation) => reservation.id !== params.id,
        );
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const { user } = renderApp('/admin/reservations');
    expect(await screen.findByRole('heading', { name: 'Бронирования' })).toBeInTheDocument();
    expect(await screen.findByText('Дюна')).toBeInTheDocument();
    expect(screen.getByText('Доступна к выдаче')).toBeInTheDocument();
    expect(screen.getByText('Экземпляр свободен')).toBeInTheDocument();
    expect(requests[0]?.searchParams.get('status')).toBe('active');

    await user.click(screen.getByRole('button', { name: /Отменить бронь Дюна/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Отменить бронь?' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Отменить бронь' }));

    await waitFor(() => {
      expect(deletedId).toBe('res-active');
    });
    expect(await screen.findByText('Бронь отменена')).toBeInTheDocument();
    expect(await screen.findByText('Броней не найдено')).toBeInTheDocument();

    await user.selectOptions(await screen.findByLabelText('Статус'), 'fulfilled');
    await waitFor(() => {
      expect(requests.some((url) => url.searchParams.get('status') === 'fulfilled')).toBe(true);
    });
    expect(await screen.findByText('Солярис')).toBeInTheDocument();
    expect(screen.getByText('Выполнена')).toBeInTheDocument();
  });
});
