import { http, HttpResponse } from 'msw';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockAuthenticated } from './authMocks';
import {
  makeBookSummary,
  makeCopySummary,
  makeLoan,
  makePageMeta,
  makeReservation,
  testReader,
} from './fixtures';
import { apiError } from './msw/handlers';
import { server } from './msw/server';
import { renderApp } from './renderApp';

function getCardByTitle(title: string): HTMLElement {
  const heading = screen.getByRole('heading', { name: title, level: 2 });
  const card = heading.closest('li');
  if (!card) {
    throw new Error(`Карточка для «${title}» не найдена`);
  }
  return card;
}

function getLoanCardByTitle(title: string): HTMLElement {
  return getCardByTitle(title);
}

describe('MyLoansPage', () => {
  it('renews an eligible loan, disables renewal for overdue loans and switches to history', async () => {
    let activeLoans = [
      makeLoan({
        id: 'loan-active',
        book: makeBookSummary({ id: 'book-1', title: 'Война и мир' }),
        copy: makeCopySummary({ id: 'copy-1', inventoryNumber: 'INV-001' }),
        dueAt: '2026-12-20T10:00:00.000Z',
        isOverdue: false,
        renewedCount: 0,
        status: 'active',
      }),
      makeLoan({
        id: 'loan-overdue',
        book: makeBookSummary({ id: 'book-2', title: 'Мастер и Маргарита' }),
        copy: makeCopySummary({ id: 'copy-2', inventoryNumber: 'INV-002' }),
        dueAt: '2026-12-05T10:00:00.000Z',
        isOverdue: true,
        renewedCount: 0,
        status: 'active',
      }),
    ];
    const returnedLoan = makeLoan({
      id: 'loan-returned',
      book: makeBookSummary({ id: 'book-3', title: 'Преступление и наказание' }),
      copy: makeCopySummary({ id: 'copy-3', inventoryNumber: 'INV-003' }),
      status: 'returned',
      returnedAt: '2026-12-05T10:00:00.000Z',
      isOverdue: false,
      renewedCount: 0,
    });
    const loanRequests: URL[] = [];
    let renewedId: string | null = null;

    mockAuthenticated(testReader);
    server.use(
      http.get('/api/loans/my', ({ request }) => {
        const url = new URL(request.url);
        loanRequests.push(url);
        const status = url.searchParams.get('status');
        const data = status === 'returned' ? [returnedLoan] : activeLoans;
        return HttpResponse.json({ data, meta: makePageMeta(data.length) });
      }),
      http.post('/api/loans/:id/renew', ({ params }) => {
        renewedId = String(params.id);
        activeLoans = activeLoans.map((loan) =>
          loan.id === params.id
            ? { ...loan, renewedCount: 1, dueAt: '2027-01-03T10:00:00.000Z' }
            : loan,
        );
        const updated = activeLoans.find((loan) => loan.id === params.id);
        return HttpResponse.json({ data: updated });
      }),
    );

    const { user } = renderApp('/my/loans');
    expect(await screen.findByRole('heading', { name: 'Мои выдачи' })).toBeInTheDocument();
    expect(await screen.findByText('Война и мир')).toBeInTheDocument();
    expect(screen.getByText('Мастер и Маргарита')).toBeInTheDocument();

    const activeCard = getLoanCardByTitle('Война и мир');
    const overdueCard = getLoanCardByTitle('Мастер и Маргарита');
    const renewActiveButton = within(activeCard).getByRole('button', {
      name: 'Продлить на 14 дней',
    });
    const renewOverdueButton = within(overdueCard).getByRole('button', {
      name: 'Продлить на 14 дней',
    });

    expect(renewActiveButton).toBeEnabled();
    expect(renewOverdueButton).toBeDisabled();
    expect(
      within(overdueCard).getByText('Продление недоступно: выдача просрочена'),
    ).toBeInTheDocument();

    await user.click(renewActiveButton);
    await waitFor(() => {
      expect(renewedId).toBe('loan-active');
    });
    expect(await screen.findByText('Срок возврата продлён на 14 дней')).toBeInTheDocument();
    await waitFor(() => {
      const updatedCard = getLoanCardByTitle('Война и мир');
      expect(
        within(updatedCard).getByText('Продление недоступно: срок уже продлевался'),
      ).toBeInTheDocument();
      expect(
        within(updatedCard).getByRole('button', { name: 'Продлить на 14 дней' }),
      ).toBeDisabled();
    });

    await user.click(screen.getByRole('tab', { name: 'История' }));
    expect(await screen.findByText('Преступление и наказание')).toBeInTheDocument();
    expect(loanRequests.some((url) => url.searchParams.get('status') === 'returned')).toBe(true);
  });
});

describe('MyReservationsPage', () => {
  it('shows a ready reservation, cancels it after confirmation and displays history', async () => {
    let activeReservations = [
      makeReservation({
        id: 'res-active',
        bookId: 'book-2',
        book: makeBookSummary({ id: 'book-2', title: 'Дюна' }),
        status: 'active',
        readyForPickup: true,
        createdAt: '2026-12-10T10:00:00.000Z',
        expiresAt: '2026-12-17T10:00:00.000Z',
      }),
    ];
    const historyReservation = makeReservation({
      id: 'res-history',
      bookId: 'book-3',
      book: makeBookSummary({ id: 'book-3', title: 'Солярис' }),
      status: 'fulfilled',
      readyForPickup: false,
      fulfilledLoanId: 'loan-9',
    });
    let deletedId: string | null = null;

    mockAuthenticated(testReader);
    server.use(
      http.get('/api/reservations/my', ({ request }) => {
        const url = new URL(request.url);
        const status = url.searchParams.get('status');
        const data =
          status === 'active' ? activeReservations : [...activeReservations, historyReservation];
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

    const { user } = renderApp('/my/reservations');
    expect(await screen.findByRole('heading', { name: 'Мои брони' })).toBeInTheDocument();
    expect(await screen.findByText('Дюна')).toBeInTheDocument();
    expect(screen.getByText('Доступна к выдаче')).toBeInTheDocument();
    expect(
      screen.getByText('Экземпляр свободен — обратитесь к библиотекарю, чтобы получить книгу.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Отменить бронь' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Отменить бронь' }));

    await waitFor(() => {
      expect(deletedId).toBe('res-active');
    });
    expect(await screen.findByText('Бронь отменена')).toBeInTheDocument();
    expect(await screen.findByText('У вас нет активных броней')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'История' }));
    expect(await screen.findByText('Солярис')).toBeInTheDocument();
    expect(screen.getByText('Выполнена')).toBeInTheDocument();
  });
});

describe('ProfilePage', () => {
  it('updates profile data and handles password change errors and success', async () => {
    let patchBody: unknown;
    let passwordAttempts = 0;

    mockAuthenticated(testReader);
    server.use(
      http.patch('/api/users/me', async ({ request }) => {
        patchBody = await request.json();
        return HttpResponse.json({
          data: {
            ...testReader,
            fullName: 'Иван Петрович',
            phone: '+375291234567',
          },
        });
      }),
      http.post('/api/users/me/password', () => {
        passwordAttempts += 1;
        if (passwordAttempts === 1) {
          return apiError(400, 'INVALID_CURRENT_PASSWORD', 'Неверный текущий пароль');
        }
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const { user } = renderApp('/profile');
    expect(await screen.findByRole('heading', { name: 'Профиль' })).toBeInTheDocument();
    expect(await screen.findByText('reader@example.com')).toBeInTheDocument();

    const fullNameInput = screen.getByLabelText('ФИО');
    await user.clear(fullNameInput);
    await user.type(fullNameInput, 'Иван Петрович');
    await user.type(screen.getByLabelText('Телефон'), '+375291234567');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(patchBody).toEqual({ fullName: 'Иван Петрович', phone: '+375291234567' });
    });
    expect(await screen.findByText('Профиль сохранён')).toBeInTheDocument();
    expect(await screen.findByText('Иван Петрович')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Текущий пароль'), 'WrongPass123');
    await user.type(screen.getByLabelText('Новый пароль'), 'NewReader12345');
    await user.type(screen.getByLabelText('Повторите новый пароль'), 'NewReader12345');
    await user.click(screen.getByRole('button', { name: 'Изменить пароль' }));

    expect(await screen.findByText('Неверный текущий пароль')).toBeInTheDocument();
    expect(passwordAttempts).toBe(1);

    await user.clear(screen.getByLabelText('Текущий пароль'));
    await user.type(screen.getByLabelText('Текущий пароль'), 'Reader12345');
    await user.click(screen.getByRole('button', { name: 'Изменить пароль' }));

    await waitFor(() => {
      expect(passwordAttempts).toBe(2);
    });
    expect(await screen.findByText('Пароль изменён')).toBeInTheDocument();
    expect(screen.getByLabelText('Текущий пароль')).toHaveValue('');
  });
});
