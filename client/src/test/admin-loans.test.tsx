import { http, HttpResponse } from 'msw';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Copy, IssueLoanInput, Loan } from '../types/api';
import { mockAuthenticated } from './authMocks';
import {
  makeBook,
  makeBookSummary,
  makeCopySummary,
  makeLoan,
  makePageMeta,
  makeUserSummary,
  testAdmin,
  testReader,
} from './fixtures';
import { server } from './msw/server';
import { renderApp } from './renderApp';

const ISO_DATE = '2026-12-01T10:00:00.000Z';

describe('AdminLoansPage', () => {
  it('renews a loan, returns another after confirmation and switches status tabs', async () => {
    let activeLoans: Loan[] = [
      makeLoan({
        id: 'loan-active',
        status: 'active',
        isOverdue: false,
        renewedCount: 0,
        book: makeBookSummary({ id: 'book-1', title: 'Война и мир' }),
        copy: makeCopySummary({ id: 'copy-1', inventoryNumber: 'INV-001' }),
        reader: makeUserSummary({
          id: 'user-1',
          fullName: 'Иван Читатель',
          email: 'reader@example.com',
        }),
      }),
      makeLoan({
        id: 'loan-overdue',
        status: 'active',
        isOverdue: true,
        renewedCount: 0,
        book: makeBookSummary({ id: 'book-2', title: 'Мастер и Маргарита' }),
        copy: makeCopySummary({ id: 'copy-2', inventoryNumber: 'INV-002' }),
        reader: makeUserSummary({
          id: 'user-2',
          fullName: 'Пётр Читатель',
          email: 'petr@example.com',
        }),
      }),
    ];
    let returnedLoans: Loan[] = [
      makeLoan({
        id: 'loan-returned',
        status: 'returned',
        returnedAt: '2026-12-18T10:00:00.000Z',
        isOverdue: false,
        renewedCount: 0,
        book: makeBookSummary({ id: 'book-3', title: 'Преступление и наказание' }),
        copy: makeCopySummary({ id: 'copy-3', inventoryNumber: 'INV-003' }),
      }),
    ];
    const loanRequests: URL[] = [];
    let renewedId: string | null = null;
    let returnedId: string | null = null;

    mockAuthenticated(testAdmin);
    server.use(
      http.get('/api/loans', ({ request }) => {
        const url = new URL(request.url);
        loanRequests.push(url);
        const status = url.searchParams.get('status');
        const data =
          status === 'overdue'
            ? activeLoans.filter((loan) => loan.isOverdue)
            : status === 'returned'
              ? returnedLoans
              : activeLoans;
        return HttpResponse.json({ data, meta: makePageMeta(data.length) });
      }),
      http.post('/api/loans/:id/renew', ({ params }) => {
        renewedId = String(params.id);
        activeLoans = activeLoans.map((loan) =>
          loan.id === params.id
            ? { ...loan, renewedCount: 1, dueAt: '2027-01-20T10:00:00.000Z' }
            : loan,
        );
        const updated = activeLoans.find((loan) => loan.id === params.id);
        return HttpResponse.json({ data: updated });
      }),
      http.post('/api/loans/:id/return', ({ params }) => {
        returnedId = String(params.id);
        const target = activeLoans.find((loan) => loan.id === params.id);
        activeLoans = activeLoans.filter((loan) => loan.id !== params.id);
        const updated: Loan | undefined = target
          ? {
              ...target,
              status: 'returned',
              returnedAt: '2026-12-19T10:00:00.000Z',
              isOverdue: false,
            }
          : undefined;
        if (updated) {
          returnedLoans = [updated, ...returnedLoans];
        }
        return HttpResponse.json({ data: updated });
      }),
    );

    const { user } = renderApp('/admin/loans');
    expect(await screen.findByRole('heading', { name: 'Выдачи' })).toBeInTheDocument();
    expect(await screen.findByText('Война и мир')).toBeInTheDocument();
    expect(screen.getByText('Мастер и Маргарита')).toBeInTheDocument();

    const activeTitle = screen.getByText('Война и мир');
    const activeRow = activeTitle.closest('tr');
    const overdueTitle = screen.getByText('Мастер и Маргарита');
    const overdueRow = overdueTitle.closest('tr');
    expect(activeRow).not.toBeNull();
    expect(overdueRow).not.toBeNull();
    if (!activeRow || !overdueRow) {
      throw new Error('Строки выдач не найдены');
    }

    const renewActiveButton = within(activeRow).getByRole('button', {
      name: /Продлить выдачу Война и мир \(INV-001\)/,
    });
    const renewOverdueButton = within(overdueRow).getByRole('button', {
      name: /Продлить выдачу Мастер и Маргарита \(INV-002\)/,
    });
    expect(renewActiveButton).toBeEnabled();
    expect(renewOverdueButton).toBeDisabled();

    await user.click(renewActiveButton);
    await waitFor(() => {
      expect(renewedId).toBe('loan-active');
    });
    expect(await screen.findByText('Срок возврата продлён на 14 дней')).toBeInTheDocument();
    await waitFor(() => {
      const updatedRow = screen.getByText('Война и мир').closest('tr');
      if (!updatedRow) {
        throw new Error('Строка выдачи не найдена');
      }
      expect(
        within(updatedRow).getByRole('button', {
          name: /Продлить выдачу Война и мир \(INV-001\)/,
        }),
      ).toBeDisabled();
    });

    await user.click(
      within(activeRow).getByRole('button', { name: /Вернуть книгу Война и мир \(INV-001\)/ }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Вернуть книгу?' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Вернуть' }));

    await waitFor(() => {
      expect(returnedId).toBe('loan-active');
    });
    expect(await screen.findByText('Книга возвращена')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Война и мир')).not.toBeInTheDocument();
    });

    await user.click(screen.getByRole('tab', { name: 'Просроченные' }));
    await waitFor(() => {
      expect(loanRequests.some((url) => url.searchParams.get('status') === 'overdue')).toBe(true);
    });

    await user.click(screen.getByRole('tab', { name: 'Возвращённые' }));
    expect(await screen.findByText('Преступление и наказание')).toBeInTheDocument();
    expect(loanRequests.some((url) => url.searchParams.get('status') === 'returned')).toBe(true);
  });

  it('issues a loan through the modal with reader and book search', async () => {
    const captured: { issuePayload: IssueLoanInput | null } = { issuePayload: null };
    const userRequests: URL[] = [];
    const activeLoan = makeLoan({
      id: 'loan-existing',
      status: 'active',
      isOverdue: false,
      book: makeBookSummary({ id: 'book-existing', title: 'Существующая книга' }),
      copy: makeCopySummary({ id: 'copy-existing', inventoryNumber: 'INV-000' }),
    });
    const bookForIssue = makeBook({
      id: 'book-1',
      title: 'Война и мир',
      availableCopies: 1,
      totalCopies: 1,
    });
    const copies: Copy[] = [
      {
        id: 'copy-1',
        bookId: 'book-1',
        inventoryNumber: 'INV-001',
        status: 'available',
        condition: 'good',
        createdAt: ISO_DATE,
        updatedAt: ISO_DATE,
      },
      {
        id: 'copy-2',
        bookId: 'book-1',
        inventoryNumber: 'INV-002',
        status: 'loaned',
        condition: 'good',
        createdAt: ISO_DATE,
        updatedAt: ISO_DATE,
      },
    ];

    mockAuthenticated(testAdmin);
    server.use(
      http.get('/api/loans', () =>
        HttpResponse.json({ data: [activeLoan], meta: makePageMeta(1) }),
      ),
      http.get('/api/users', ({ request }) => {
        const url = new URL(request.url);
        userRequests.push(url);
        return HttpResponse.json({ data: [testReader], meta: makePageMeta(1, { limit: 10 }) });
      }),
      http.get('/api/books', () =>
        HttpResponse.json({ data: [bookForIssue], meta: makePageMeta(1, { limit: 10 }) }),
      ),
      http.get('/api/books/book-1/copies', () => HttpResponse.json({ data: copies })),
      http.post('/api/loans', async ({ request }) => {
        captured.issuePayload = (await request.json()) as IssueLoanInput;
        const issued = makeLoan({
          id: 'loan-new',
          copyId: 'copy-1',
          readerId: testReader.id,
          book: makeBookSummary({ id: 'book-1', title: 'Война и мир' }),
          copy: makeCopySummary({ id: 'copy-1', inventoryNumber: 'INV-001' }),
          reader: makeUserSummary({
            id: testReader.id,
            fullName: testReader.fullName,
            email: testReader.email,
          }),
        });
        return HttpResponse.json({ data: issued }, { status: 201 });
      }),
    );

    const { user } = renderApp('/admin/loans');
    expect(await screen.findByRole('heading', { name: 'Выдачи' })).toBeInTheDocument();
    expect(await screen.findByText('Существующая книга')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Оформить выдачу' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Оформить выдачу' })).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('Читатель'), 'иван');
    await waitFor(
      () => {
        expect(userRequests.some((url) => url.searchParams.get('q') === 'иван')).toBe(true);
      },
      { timeout: 2000 },
    );
    const readerButton = await within(dialog).findByRole('button', { name: /Иван Читатель/ });
    await user.click(readerButton);
    expect(within(dialog).getByText('Иван Читатель')).toBeInTheDocument();

    const bookButton = await within(dialog).findByRole('button', { name: /Война и мир/ });
    await user.click(bookButton);

    const copySelect = await within(dialog).findByLabelText('Экземпляр');
    await user.selectOptions(copySelect, 'copy-1');
    await user.click(within(dialog).getByRole('button', { name: 'Выдать' }));

    await waitFor(() => {
      expect(captured.issuePayload).not.toBeNull();
    });
    expect(captured.issuePayload).toMatchObject({
      copyId: 'copy-1',
      readerId: testReader.id,
    });
    expect(new Date(captured.issuePayload?.dueAt ?? 0).getTime()).toBeGreaterThan(Date.now());
    expect(
      await screen.findByText('Книга «Война и мир» выдана читателю Иван Читатель'),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
