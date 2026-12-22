import { http, HttpResponse } from 'msw';
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { apiError } from './msw/handlers';
import { server } from './msw/server';
import { testAdmin, testReader } from './fixtures';
import { renderApp } from './renderApp';

describe('LoginPage', () => {
  it('validates the form and logs in a reader, redirecting to the catalog', async () => {
    let loginPayload: unknown;
    server.use(
      http.post('/api/auth/login', async ({ request }) => {
        loginPayload = await request.json();
        return HttpResponse.json({
          data: { accessToken: 'reader-token', user: testReader },
        });
      }),
    );

    const { user, router } = renderApp('/login');
    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Войти' }));
    expect(await screen.findByText('Введите email')).toBeInTheDocument();
    expect(await screen.findByText('Введите пароль')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Email'), 'invalid-email');
    await user.type(screen.getByLabelText('Пароль'), 'Reader12345');
    await user.click(screen.getByRole('button', { name: 'Войти' }));
    expect(await screen.findByText('Некорректный email')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Email'));
    await user.type(screen.getByLabelText('Email'), 'reader@example.com');
    await user.click(screen.getByRole('button', { name: 'Войти' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
    expect(await screen.findByRole('heading', { name: 'Каталог книг' })).toBeInTheDocument();
    expect(await screen.findByText('Иван Читатель')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Мои выдачи' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Мои брони' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Панель' })).not.toBeInTheDocument();
    expect(loginPayload).toEqual({ email: 'reader@example.com', password: 'Reader12345' });
  });

  it('redirects an admin to /admin after login', async () => {
    server.use(
      http.post('/api/auth/login', () =>
        HttpResponse.json({ data: { accessToken: 'admin-token', user: testAdmin } }),
      ),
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

    const { user, router } = renderApp('/login');
    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();

    await user.type(screen.getByLabelText('Email'), 'admin@example.com');
    await user.type(screen.getByLabelText('Пароль'), 'bubich1234');
    await user.click(screen.getByRole('button', { name: 'Войти' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/admin');
    });
    expect(await screen.findByRole('heading', { name: 'Дашборд' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Панель' })).toBeInTheDocument();
  });

  it('shows a form error for invalid credentials', async () => {
    server.use(
      http.post('/api/auth/login', () =>
        apiError(401, 'UNAUTHORIZED', 'Неверный email или пароль'),
      ),
    );

    const { user, router } = renderApp('/login');
    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();

    await user.type(screen.getByLabelText('Email'), 'reader@example.com');
    await user.type(screen.getByLabelText('Пароль'), 'WrongPass123');
    await user.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Неверный email или пароль');
    expect(router.state.location.pathname).toBe('/login');
  });
});

describe('RegisterPage', () => {
  it('validates password confirmation and registers a new reader', async () => {
    let registerPayload: unknown;
    server.use(
      http.post('/api/auth/register', async ({ request }) => {
        registerPayload = await request.json();
        return HttpResponse.json({ data: testReader }, { status: 201 });
      }),
    );

    const { user, router } = renderApp('/register');
    expect(
      await screen.findByRole('heading', { name: 'Регистрация читателя' }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('ФИО'), 'Новый Читатель');
    await user.type(screen.getByLabelText('Email'), 'new@example.com');
    await user.type(screen.getByLabelText('Телефон'), '+375291112233');
    await user.type(screen.getByLabelText('Пароль'), 'Reader12345');
    await user.type(screen.getByLabelText('Повторите пароль'), 'Different12345');
    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));
    expect(await screen.findByText('Пароли не совпадают')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Повторите пароль'));
    await user.type(screen.getByLabelText('Повторите пароль'), 'Reader12345');
    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/login');
    });
    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();
    expect(
      await screen.findByText('Регистрация прошла успешно. Войдите в систему.'),
    ).toBeInTheDocument();
    expect(registerPayload).toEqual({
      fullName: 'Новый Читатель',
      email: 'new@example.com',
      phone: '+375291112233',
      password: 'Reader12345',
    });
  });

  it('shows a field error when email is already registered', async () => {
    server.use(
      http.post('/api/auth/register', () =>
        apiError(409, 'EMAIL_ALREADY_EXISTS', 'Пользователь с таким email уже существует'),
      ),
    );

    const { user } = renderApp('/register');
    expect(
      await screen.findByRole('heading', { name: 'Регистрация читателя' }),
    ).toBeInTheDocument();

    await user.type(screen.getByLabelText('ФИО'), 'Существующий Читатель');
    await user.type(screen.getByLabelText('Email'), 'reader@example.com');
    await user.type(screen.getByLabelText('Пароль'), 'Reader12345');
    await user.type(screen.getByLabelText('Повторите пароль'), 'Reader12345');
    await user.click(screen.getByRole('button', { name: 'Зарегистрироваться' }));

    expect(
      await screen.findByText('Пользователь с таким email уже существует'),
    ).toBeInTheDocument();
  });
});
