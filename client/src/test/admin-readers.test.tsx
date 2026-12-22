import { http, HttpResponse } from 'msw';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CreateUserInput, User, UserDetails } from '../types/api';
import { mockAuthenticated } from './authMocks';
import {
  makeBookSummary,
  makeCopySummary,
  makeLoan,
  makePageMeta,
  makeReservation,
  makeUserSummary,
  testAdmin,
  testReader,
} from './fixtures';
import { server } from './msw/server';
import { renderApp } from './renderApp';

const ISO_DATE = '2026-12-01T10:00:00.000Z';

function makeReaderDetails(reader: User): UserDetails {
  const readerSummary = makeUserSummary({
    id: reader.id,
    fullName: reader.fullName,
    email: reader.email,
  });
  return {
    ...reader,
    activeLoansCount: 1,
    overdueLoansCount: 1,
    activeReservationsCount: 1,
    activeLoans: [
      makeLoan({
        id: 'loan-1',
        isOverdue: true,
        status: 'active',
        book: makeBookSummary({ id: 'book-1', title: 'Война и мир' }),
        copy: makeCopySummary({ id: 'copy-1', inventoryNumber: 'INV-001' }),
        reader: readerSummary,
      }),
    ],
    activeReservations: [
      makeReservation({
        id: 'res-1',
        bookId: 'book-2',
        book: makeBookSummary({ id: 'book-2', title: 'Дюна' }),
        reader: readerSummary,
        status: 'active',
        readyForPickup: true,
      }),
    ],
  };
}

describe('AdminReadersPage', () => {
  it('shows user details, blocks and unblocks a reader', async () => {
    let reader: User = { ...testReader, fullName: 'Иван Читатель', isActive: true };
    const patchBodies: unknown[] = [];

    server.use(
      http.get('/api/users', () => HttpResponse.json({ data: [reader], meta: makePageMeta(1) })),
      http.get('/api/users/:id', () => HttpResponse.json({ data: makeReaderDetails(reader) })),
      http.patch('/api/users/:id', async ({ request }) => {
        const body = (await request.json()) as { isActive?: boolean };
        patchBodies.push(body);
        if (typeof body.isActive === 'boolean') {
          reader = { ...reader, isActive: body.isActive };
        }
        return HttpResponse.json({ data: reader });
      }),
    );
    // Регистрируем /users/me последним, чтобы он не перехватывался шаблоном /users/:id.
    mockAuthenticated(testAdmin);

    const { user } = renderApp('/admin/readers');
    expect(
      await screen.findByRole('heading', { name: 'Читатели и пользователи' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Иван Читатель')).toBeInTheDocument();
    expect(screen.getByText('reader@example.com')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Открыть карточку Иван Читатель' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByRole('heading', { name: 'Карточка пользователя' }),
    ).toBeInTheDocument();
    expect(await within(dialog).findByText('Война и мир')).toBeInTheDocument();
    expect(within(dialog).getByText('Дюна')).toBeInTheDocument();
    expect(within(dialog).getByText('Доступна к выдаче')).toBeInTheDocument();
    expect(within(dialog).getByRole('article', { name: 'Активные выдачи' })).toHaveTextContent('1');
    expect(within(dialog).getByRole('article', { name: 'Просрочки' })).toHaveTextContent('1');
    expect(within(dialog).getByRole('article', { name: 'Активные брони' })).toHaveTextContent('1');

    await user.click(within(dialog).getByRole('button', { name: 'Заблокировать' }));
    expect(
      within(dialog).getByText(/Заблокировать пользователя «Иван Читатель»\?/),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Заблокировать' }));

    await waitFor(() => {
      expect(patchBodies).toEqual([{ isActive: false }]);
    });
    expect(await screen.findByText('Пользователь заблокирован')).toBeInTheDocument();
    await waitFor(() => {
      expect(within(dialog).getByText('Заблокирован')).toBeInTheDocument();
    });
    expect(within(dialog).getByRole('button', { name: 'Разблокировать' })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Разблокировать' }));
    await waitFor(() => {
      expect(patchBodies).toEqual([{ isActive: false }, { isActive: true }]);
    });
    expect(await screen.findByText('Пользователь разблокирован')).toBeInTheDocument();
    await waitFor(() => {
      expect(within(dialog).getByText('Активен')).toBeInTheDocument();
    });
  });

  it('creates a new user with the chosen role', async () => {
    let users: User[] = [{ ...testReader, fullName: 'Иван Читатель' }];
    let createPayload: CreateUserInput | null = null;
    const initial = users[0];
    if (!initial) {
      throw new Error('Не создан тестовый читатель');
    }

    mockAuthenticated(testAdmin);
    server.use(
      http.get('/api/users', () =>
        HttpResponse.json({ data: users, meta: makePageMeta(users.length) }),
      ),
      http.post('/api/users', async ({ request }) => {
        createPayload = (await request.json()) as CreateUserInput;
        const newUser: User = {
          id: 'user-new',
          email: createPayload.email,
          fullName: createPayload.fullName,
          phone: createPayload.phone ?? null,
          role: createPayload.role ?? 'reader',
          isActive: true,
          createdAt: ISO_DATE,
          updatedAt: ISO_DATE,
        };
        users = [newUser, ...users];
        return HttpResponse.json({ data: newUser }, { status: 201 });
      }),
    );

    const { user } = renderApp('/admin/readers');
    expect(await screen.findByText('Иван Читатель')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Создать пользователя' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Новый пользователь' })).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText('ФИО'), 'Новый Библиотекарь');
    await user.type(within(dialog).getByLabelText('Email'), 'new.admin@example.com');
    await user.type(within(dialog).getByLabelText('Пароль'), 'AdminPass123');
    await user.selectOptions(within(dialog).getByLabelText('Роль'), 'admin');
    await user.click(within(dialog).getByRole('button', { name: 'Создать' }));

    await waitFor(() => {
      expect(createPayload).toEqual({
        fullName: 'Новый Библиотекарь',
        email: 'new.admin@example.com',
        phone: null,
        password: 'AdminPass123',
        role: 'admin',
      });
    });
    expect(await screen.findByText('Пользователь создан')).toBeInTheDocument();
    expect(await screen.findByText('Новый Библиотекарь')).toBeInTheDocument();
    expect(await screen.findByText('new.admin@example.com')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
