import { http, HttpResponse } from 'msw';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Book, BookInput, Copy } from '../types/api';
import { mockAuthenticated } from './authMocks';
import { makeAuthor, makeBook, makeGenre, makePageMeta, testAdmin } from './fixtures';
import { server } from './msw/server';
import { renderApp } from './renderApp';

const ISO_DATE = '2026-12-01T10:00:00.000Z';

describe('AdminBooksPage', () => {
  it('lists and searches books, then deletes a book after confirmation', async () => {
    let books = [
      makeBook({ id: 'book-1', title: 'Война и мир' }),
      makeBook({
        id: 'book-2',
        title: 'Евгений Онегин',
        isbn: null,
        availableCopies: 0,
        totalCopies: 1,
        authors: [makeAuthor({ id: 'author-2', firstName: 'Александр', lastName: 'Пушкин' })],
      }),
    ];
    let deletedId: string | null = null;
    const bookRequests: URL[] = [];

    mockAuthenticated(testAdmin);
    server.use(
      http.get('/api/genres', () => HttpResponse.json({ data: [makeGenre()] })),
      http.get('/api/books', ({ request }) => {
        const url = new URL(request.url);
        bookRequests.push(url);
        const q = (url.searchParams.get('q') ?? '').toLowerCase();
        const filtered = q
          ? books.filter(
              (book) =>
                book.title.toLowerCase().includes(q) ||
                book.authors.some((author) =>
                  `${author.lastName} ${author.firstName}`.toLowerCase().includes(q),
                ),
            )
          : books;
        return HttpResponse.json({ data: filtered, meta: makePageMeta(filtered.length) });
      }),
      http.delete('/api/books/:id', ({ params }) => {
        deletedId = String(params.id);
        books = books.filter((book) => book.id !== params.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const { user } = renderApp('/admin/books');
    expect(await screen.findByRole('heading', { name: 'Книги' })).toBeInTheDocument();
    expect(await screen.findByText('Война и мир')).toBeInTheDocument();
    expect(screen.getByText('ISBN 9785171184627')).toBeInTheDocument();
    expect(
      await screen.findByRole('button', { name: 'Редактировать книгу Война и мир' }),
    ).toBeInTheDocument();

    const searchInput = screen.getByLabelText('Поиск книг');
    await user.type(searchInput, 'пушкин');
    await waitFor(
      () => {
        expect(bookRequests.some((url) => url.searchParams.get('q') === 'пушкин')).toBe(true);
      },
      { timeout: 2000 },
    );
    await waitFor(() => {
      expect(screen.queryByText('Война и мир')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Евгений Онегин')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Удалить книгу Евгений Онегин' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Удалить книгу?' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Удалить' }));

    await waitFor(() => {
      expect(deletedId).toBe('book-2');
    });
    expect(await screen.findByText('Книга удалена')).toBeInTheDocument();
    expect(await screen.findByText('Книги не найдены')).toBeInTheDocument();
  });

  it('creates a book, adds and toggles copies, updates the book and deletes a copy', async () => {
    const author = makeAuthor();
    const genre = makeGenre();
    let createdPayload: BookInput | null = null;
    let updatedPayload: BookInput | null = null;
    let copies: Copy[] = [];
    const copyPayloads: unknown[] = [];
    let createdBook: Book = makeBook({
      id: 'book-new',
      title: 'Новая книга',
      isbn: '9785171184627',
      authors: [author],
      genre,
      availableCopies: 0,
      totalCopies: 0,
    });

    mockAuthenticated(testAdmin);
    server.use(
      http.get('/api/authors', () =>
        HttpResponse.json({ data: [author], meta: makePageMeta(1, { limit: 100 }) }),
      ),
      http.get('/api/genres', () => HttpResponse.json({ data: [genre] })),
      http.post('/api/books', async ({ request }) => {
        createdPayload = (await request.json()) as BookInput;
        createdBook = {
          ...createdBook,
          title: createdPayload.title,
          isbn: createdPayload.isbn ?? null,
          description: createdPayload.description ?? null,
          publicationYear: createdPayload.publicationYear ?? null,
          publisher: createdPayload.publisher ?? null,
          genre,
          authors: [author],
        };
        return HttpResponse.json({ data: createdBook }, { status: 201 });
      }),
      http.get('/api/books/book-new', () => HttpResponse.json({ data: createdBook })),
      http.put('/api/books/book-new', async ({ request }) => {
        updatedPayload = (await request.json()) as BookInput;
        createdBook = { ...createdBook, title: updatedPayload.title };
        return HttpResponse.json({ data: createdBook });
      }),
      http.get('/api/books/book-new/copies', () => HttpResponse.json({ data: copies })),
      http.post('/api/books/book-new/copies', async ({ request }) => {
        const body = (await request.json()) as { inventoryNumber: string; condition: string };
        copyPayloads.push(body);
        const copy: Copy = {
          id: 'copy-new',
          bookId: 'book-new',
          inventoryNumber: body.inventoryNumber,
          status: 'available',
          condition: 'good',
          createdAt: ISO_DATE,
          updatedAt: ISO_DATE,
        };
        copies = [copy];
        return HttpResponse.json({ data: copy }, { status: 201 });
      }),
      http.patch('/api/copies/copy-new', async ({ request }) => {
        const body = (await request.json()) as { status: 'available' | 'written_off' };
        copies = copies.map((copy) => ({ ...copy, status: body.status }));
        const updated = copies[0];
        if (!updated) {
          return HttpResponse.json({}, { status: 404 });
        }
        return HttpResponse.json({ data: updated });
      }),
      http.delete('/api/copies/copy-new', () => {
        copies = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const { user, router } = renderApp('/admin/books/new');
    expect(await screen.findByRole('heading', { name: 'Новая книга' })).toBeInTheDocument();

    const titleInput = await screen.findByLabelText(/^Название/);
    await user.type(titleInput, 'Новая книга');
    await user.type(screen.getByLabelText('ISBN'), '978-5-17-118462-7');
    await user.type(screen.getByLabelText('Год публикации'), '2020');
    await user.selectOptions(screen.getByLabelText('Жанр'), genre.id);
    await user.click(screen.getByRole('checkbox', { name: 'Толстой Лев' }));
    await user.click(screen.getByRole('button', { name: 'Создать книгу' }));

    await waitFor(() => {
      expect(createdPayload).not.toBeNull();
    });
    expect(createdPayload).toMatchObject({
      title: 'Новая книга',
      isbn: '978-5-17-118462-7',
      genreId: genre.id,
      authorIds: [author.id],
      publicationYear: 2020,
      description: null,
      publisher: null,
      coverUrl: null,
    });

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/admin/books/book-new/edit');
    });
    expect(
      await screen.findByRole('heading', { name: 'Редактирование книги' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('Книга создана. Теперь добавьте экземпляры.'),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Экземпляров пока нет/)).toBeInTheDocument();

    await user.type(screen.getByLabelText('Инвентарный номер'), 'INV-100');
    await user.click(screen.getByRole('button', { name: 'Добавить экземпляр' }));
    await waitFor(() => {
      expect(copyPayloads).toEqual([{ inventoryNumber: 'INV-100', condition: 'good' }]);
    });
    expect(await screen.findByText('INV-100')).toBeInTheDocument();
    expect(await screen.findByText('Доступен')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Списать экземпляр INV-100' }));
    expect(await screen.findByText('Списан')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Вернуть в оборот экземпляр INV-100' }));
    expect(await screen.findByText('Доступен')).toBeInTheDocument();

    const editTitleInput = screen.getByLabelText(/^Название/);
    await user.clear(editTitleInput);
    await user.type(editTitleInput, 'Новая книга (изм.)');
    await user.click(screen.getByRole('button', { name: 'Сохранить изменения' }));
    await waitFor(() => {
      expect(updatedPayload).toMatchObject({
        title: 'Новая книга (изм.)',
        authorIds: [author.id],
      });
    });
    expect(await screen.findByText('Книга обновлена')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Удалить экземпляр INV-100' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Удалить экземпляр?' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Удалить' }));
    await waitFor(() => {
      expect(copies).toHaveLength(0);
    });
    expect(await screen.findByText(/Экземпляров пока нет/)).toBeInTheDocument();
  });
});
