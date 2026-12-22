import { http, HttpResponse } from 'msw';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeAuthor, makeBook, makeGenre, makePageMeta } from './fixtures';
import { apiError } from './msw/handlers';
import { server } from './msw/server';
import { renderApp } from './renderApp';

describe('CatalogPage', () => {
  it('renders books with availability badges and updates the search query after debounce', async () => {
    const classic = makeGenre({ id: 'genre-1', name: 'Классика' });
    const poetry = makeGenre({ id: 'genre-2', name: 'Поэзия' });
    const tolstoy = makeAuthor();
    const pushkin = makeAuthor({
      id: 'author-2',
      firstName: 'Александр',
      lastName: 'Пушкин',
    });
    const war = makeBook({
      id: 'book-1',
      title: 'Война и мир',
      genre: classic,
      authors: [tolstoy],
      availableCopies: 1,
      totalCopies: 2,
    });
    const eugene = makeBook({
      id: 'book-2',
      title: 'Евгений Онегин',
      genre: poetry,
      authors: [pushkin],
      availableCopies: 0,
      totalCopies: 1,
      publicationYear: 1833,
    });
    const bookRequests: URL[] = [];

    server.use(
      http.get('/api/genres', () => HttpResponse.json({ data: [classic, poetry] })),
      http.get('/api/authors', () =>
        HttpResponse.json({ data: [tolstoy, pushkin], meta: makePageMeta(2, { limit: 100 }) }),
      ),
      http.get('/api/books', ({ request }) => {
        const url = new URL(request.url);
        bookRequests.push(url);
        const q = url.searchParams.get('q') ?? '';
        const data = q === 'пушкин' ? [eugene] : [war, eugene];
        return HttpResponse.json({ data, meta: makePageMeta(data.length) });
      }),
    );

    const { user } = renderApp('/');

    expect(await screen.findByRole('heading', { name: 'Каталог книг' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Война и мир' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Евгений Онегин' })).toBeInTheDocument();
    expect(screen.getByText('Доступно: 1 из 2')).toBeInTheDocument();
    expect(screen.getByText('Нет в наличии')).toBeInTheDocument();

    const warCard = screen.getByRole('link', { name: 'Война и мир' }).closest('article');
    const eugeneCard = screen.getByRole('link', { name: 'Евгений Онегин' }).closest('article');
    expect(warCard).not.toBeNull();
    expect(eugeneCard).not.toBeNull();
    if (!warCard || !eugeneCard) {
      throw new Error('Карточки книг не найдены');
    }
    expect(within(warCard).getByText('Толстой Лев')).toBeInTheDocument();
    expect(within(eugeneCard).getByText('Пушкин Александр')).toBeInTheDocument();
    expect(bookRequests[0]?.searchParams.get('q')).toBeNull();

    const searchInput = screen.getByLabelText('Поиск');
    await user.type(searchInput, 'пушкин');

    await waitFor(
      () => {
        expect(bookRequests.some((url) => url.searchParams.get('q') === 'пушкин')).toBe(true);
      },
      { timeout: 2000 },
    );
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Война и мир' })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'Евгений Онегин' })).toBeInTheDocument();
    expect(screen.getByText(/Найдено книг:/)).toHaveTextContent('Найдено книг: 1');
    expect(searchInput).toHaveValue('пушкин');
  });

  it('syncs filter, sort and pagination controls with API requests and resets them', async () => {
    const genre = makeGenre({ id: 'genre-1', name: 'Классика' });
    const author = makeAuthor({ id: 'author-2' });
    const book = makeBook();
    const bookRequests: URL[] = [];

    server.use(
      http.get('/api/genres', () => HttpResponse.json({ data: [genre] })),
      http.get('/api/authors', () =>
        HttpResponse.json({ data: [author], meta: makePageMeta(1, { limit: 100 }) }),
      ),
      http.get('/api/books', ({ request }) => {
        const url = new URL(request.url);
        bookRequests.push(url);
        const page = Number(url.searchParams.get('page') ?? '1');
        return HttpResponse.json({
          data: [book],
          meta: makePageMeta(35, { page, limit: 20 }),
        });
      }),
    );

    const { user } = renderApp('/');
    expect(await screen.findByRole('link', { name: book.title })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Вперёд' }));
    await waitFor(() => {
      expect(bookRequests.at(-1)?.searchParams.get('page')).toBe('2');
    });

    await user.selectOptions(screen.getByLabelText('Жанр'), genre.id);
    await waitFor(() => {
      const last = bookRequests.at(-1);
      expect(last?.searchParams.get('genreId')).toBe(genre.id);
      expect(last?.searchParams.get('page')).toBe('1');
    });

    await user.selectOptions(screen.getByLabelText('Автор'), author.id);
    await waitFor(() => {
      expect(bookRequests.at(-1)?.searchParams.get('authorId')).toBe(author.id);
    });

    await user.click(screen.getByRole('checkbox', { name: 'Только доступные' }));
    await waitFor(() => {
      expect(bookRequests.at(-1)?.searchParams.get('available')).toBe('true');
    });

    await user.selectOptions(screen.getByLabelText('Сортировка'), 'publicationYear');
    await waitFor(() => {
      expect(bookRequests.at(-1)?.searchParams.get('sort')).toBe('publicationYear');
    });

    await user.selectOptions(screen.getByLabelText('Порядок'), 'desc');
    await waitFor(() => {
      expect(bookRequests.at(-1)?.searchParams.get('order')).toBe('desc');
    });

    await user.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Сбросить фильтры' })).toBeDisabled();
    });
    expect(screen.getByLabelText('Жанр')).toHaveValue('');
    expect(screen.getByLabelText('Автор')).toHaveValue('');
    expect(screen.getByRole('checkbox', { name: 'Только доступные' })).not.toBeChecked();
    expect(screen.getByLabelText('Сортировка')).toHaveValue('title');
    expect(screen.getByLabelText('Порядок')).toHaveValue('asc');
    expect(screen.getByLabelText('Поиск')).toHaveValue('');
    expect(screen.getByRole('link', { name: book.title })).toBeInTheDocument();
  });

  it('shows an error state and retries loading the catalog', async () => {
    let bookCalls = 0;
    server.use(
      http.get('/api/books', () => {
        bookCalls += 1;
        if (bookCalls === 1) {
          return apiError(400, 'VALIDATION_ERROR', 'Некорректный запрос');
        }
        return HttpResponse.json({ data: [makeBook()], meta: makePageMeta(1) });
      }),
    );

    const { user } = renderApp('/');
    expect(await screen.findByText('Некорректный запрос')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByRole('link', { name: 'Война и мир' })).toBeInTheDocument();
    expect(bookCalls).toBe(2);
  });
});
