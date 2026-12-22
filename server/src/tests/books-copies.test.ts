import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { pool, query } from '../db/pool.js';
import type { BookDto, CopyDto } from '../shared/dto.js';
import {
  bearer,
  bodyAs,
  createActor,
  createAuthor,
  createBook,
  createCopy,
  createGenre,
  createLoanDirect,
  expectApiError,
  type Actor,
} from './helpers.js';

const app = createApp();

let adminActor: Actor;
let readerActor: Actor;

beforeEach(async () => {
  adminActor = await createActor(app, {
    role: 'admin',
    email: 'admin@example.com',
    fullName: 'Администратор',
  });
  readerActor = await createActor(app, {
    role: 'reader',
    email: 'reader@example.com',
    fullName: 'Читатель',
  });
});

interface BookListBody {
  data: BookDto[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

interface ErrorWithDetails {
  error: { code: string; details: Array<{ path: string; message: string }> };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

describe('books API', () => {
  it('creates a book with normalized ISBN, authors M:N and genre', async () => {
    const author1 = await createAuthor({ firstName: 'Лев', lastName: 'Толстой' });
    const author2 = await createAuthor({ firstName: 'Алексей', lastName: 'Толстой' });
    const genre = await createGenre({ name: 'Классика' });

    const response = await request(app)
      .post('/api/books')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({
        title: '  Война и мир  ',
        isbn: '978-5-17-118462-7',
        description: '  Роман-эпопея  ',
        publicationYear: 1869,
        publisher: '  АСТ  ',
        genreId: genre.id,
        coverUrl: 'https://example.org/covers/war.jpg',
        authorIds: [author1.id, author2.id],
      });

    expect(response.status).toBe(201);
    const book = bodyAs<{ data: BookDto }>(response).data;
    expect(book).toMatchObject({
      title: 'Война и мир',
      isbn: '9785171184627',
      description: 'Роман-эпопея',
      publicationYear: 1869,
      publisher: 'АСТ',
      coverUrl: 'https://example.org/covers/war.jpg',
      availableCopies: 0,
      totalCopies: 0,
    });
    expect(book.genre).toMatchObject({ id: genre.id, name: 'Классика' });
    expect(book.authors.map((author) => author.id).sort()).toEqual([author1.id, author2.id].sort());

    const links = await query<{ count: string }>(
      pool,
      'SELECT COUNT(*)::text AS count FROM book_authors WHERE book_id = $1',
      [book.id],
    );
    expect(links.rows[0]?.count).toBe('2');

    const isbn10 = await request(app)
      .post('/api/books')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ title: 'Книга с ISBN-10', isbn: '5-02-013850-x', authorIds: [author1.id] });
    expect(isbn10.status).toBe(201);
    expect(bodyAs<{ data: BookDto }>(isbn10).data.isbn).toBe('502013850X');

    const emptyIsbn = await request(app)
      .post('/api/books')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ title: 'Книга без ISBN', isbn: '   ', authorIds: [author1.id] });
    expect(emptyIsbn.status).toBe(201);
    expect(bodyAs<{ data: BookDto }>(emptyIsbn).data.isbn).toBeNull();
  });

  it('validates book input, references, unique ISBN and admin role', async () => {
    const author = await createAuthor();
    const currentYear = new Date().getFullYear();
    const base = { title: 'Корректная книга', authorIds: [author.id] };

    const invalidPayloads = [
      { ...base, title: '' },
      { ...base, isbn: '123' },
      { ...base, isbn: 'abc' },
      { ...base, coverUrl: 'ftp://example.org/cover.jpg' },
      { ...base, publicationYear: 999 },
      { ...base, publicationYear: currentYear + 2 },
      { ...base, publicationYear: 2000.5 },
      { ...base, authorIds: [] },
      { ...base, authorIds: [author.id, author.id] },
      { ...base, authorIds: Array.from({ length: 11 }, () => randomUUID()) },
      { ...base, extra: 'unknown' },
    ];

    for (const payload of invalidPayloads) {
      const response = await request(app)
        .post('/api/books')
        .set('Authorization', bearer(adminActor.accessToken))
        .send(payload);
      expectApiError(response, 400, 'VALIDATION_ERROR');
      expect(bodyAs<ErrorWithDetails>(response).error.details.length).toBeGreaterThan(0);
    }

    const invalidIsbnFormat = await request(app)
      .post('/api/books')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ ...base, isbn: '12345' });
    expect(invalidIsbnFormat.status).toBe(400);
    expect(bodyAs<ErrorWithDetails>(invalidIsbnFormat).error).toMatchObject({
      code: 'VALIDATION_ERROR',
    });
    expect(
      bodyAs<ErrorWithDetails>(invalidIsbnFormat).error.details.some(
        (issue) => issue.path === 'isbn',
      ),
    ).toBe(true);

    const missingAuthor = await request(app)
      .post('/api/books')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ title: 'Книга', authorIds: [UNKNOWN_ID] });
    expectApiError(missingAuthor, 400, 'INVALID_REFERENCE');

    const missingGenre = await request(app)
      .post('/api/books')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ title: 'Книга', authorIds: [author.id], genreId: UNKNOWN_ID });
    expectApiError(missingGenre, 400, 'INVALID_REFERENCE');

    await createBook({ title: 'Первая', isbn: '9785171184627', authorIds: [author.id] });
    const duplicateIsbn = await request(app)
      .post('/api/books')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ title: 'Вторая', isbn: '978-5-17-118462-7', authorIds: [author.id] });
    expectApiError(duplicateIsbn, 409, 'BOOK_ISBN_EXISTS');

    const reader = await request(app)
      .post('/api/books')
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ title: 'Книга', authorIds: [author.id] });
    expectApiError(reader, 403, 'FORBIDDEN');

    const noAuth = await request(app)
      .post('/api/books')
      .send({ title: 'Книга', authorIds: [author.id] });
    expectApiError(noAuth, 401, 'UNAUTHORIZED');
  });

  it('returns a book by id with authors, genre and availability counts', async () => {
    const author = await createAuthor({ firstName: 'Лев', lastName: 'Толстой' });
    const genre = await createGenre({ name: 'Классика' });
    const book = await createBook({
      title: 'Война и мир',
      publicationYear: 1869,
      genreId: genre.id,
      authorIds: [author.id],
    });
    await createCopy({ bookId: book.id, status: 'available' });
    await createCopy({ bookId: book.id, status: 'loaned' });

    const response = await request(app).get(`/api/books/${book.id}`);
    expect(response.status).toBe(200);
    const data = bodyAs<{ data: BookDto }>(response).data;
    expect(data).toMatchObject({
      id: book.id,
      title: 'Война и мир',
      availableCopies: 1,
      totalCopies: 2,
    });
    expect(data.authors).toHaveLength(1);
    expect(data.authors[0]).toMatchObject({ id: author.id, firstName: 'Лев' });
    expect(data.genre).toMatchObject({ id: genre.id, name: 'Классика' });

    const unknown = await request(app).get(`/api/books/${UNKNOWN_ID}`);
    expectApiError(unknown, 404, 'NOT_FOUND');
    const badId = await request(app).get('/api/books/not-a-uuid');
    expectApiError(badId, 400, 'VALIDATION_ERROR');
  });

  it('filters, searches, sorts and paginates the catalog', async () => {
    const genre1 = await createGenre({ name: 'Классика' });
    const genre2 = await createGenre({ name: 'Поэзия' });
    const tolstoy = await createAuthor({ firstName: 'Лев', lastName: 'Толстой' });
    const pushkin = await createAuthor({ firstName: 'Александр', lastName: 'Пушкин' });

    const war = await createBook({
      title: 'Война и мир',
      isbn: '9785171184627',
      publicationYear: 1869,
      genreId: genre1.id,
      authorIds: [tolstoy.id],
    });
    const eugene = await createBook({
      title: 'Евгений Онегин',
      publicationYear: 1833,
      genreId: genre2.id,
      authorIds: [pushkin.id],
    });
    const anna = await createBook({
      title: 'Анна Каренина',
      publicationYear: 1878,
      genreId: genre1.id,
      authorIds: [tolstoy.id],
    });

    await createCopy({ bookId: war.id, status: 'available' });
    await createCopy({ bookId: war.id, status: 'loaned' });
    await createCopy({ bookId: eugene.id, status: 'written_off' });

    const all = await request(app).get('/api/books?sort=publicationYear&order=asc');
    expect(all.status).toBe(200);
    const allBody = bodyAs<BookListBody>(all);
    expect(allBody.data.map((book) => book.title)).toEqual([
      'Евгений Онегин',
      'Война и мир',
      'Анна Каренина',
    ]);
    expect(allBody.meta).toEqual({ page: 1, limit: 20, total: 3, totalPages: 1 });
    const warDto = allBody.data.find((book) => book.id === war.id);
    expect(warDto).toMatchObject({ availableCopies: 1, totalCopies: 2 });
    const annaDto = allBody.data.find((book) => book.id === anna.id);
    expect(annaDto).toMatchObject({ availableCopies: 0, totalCopies: 0 });

    const desc = await request(app).get('/api/books?sort=publicationYear&order=desc');
    expect(bodyAs<BookListBody>(desc).data.map((book) => book.title)).toEqual([
      'Анна Каренина',
      'Война и мир',
      'Евгений Онегин',
    ]);

    const searchCases: Array<[string, string[]]> = [
      ['война', [war.id]],
      ['пушкин', [eugene.id]],
      ['9785171184627', [war.id]],
      ['толстой', [anna.id, war.id]],
      ['лев толстой', [anna.id, war.id]],
      ['онегин', [eugene.id]],
    ];

    for (const [query, expectedIds] of searchCases) {
      const response = await request(app).get(
        `/api/books?q=${encodeURIComponent(query)}&sort=publicationYear&order=asc`,
      );
      expect(response.status).toBe(200);
      const body = bodyAs<BookListBody>(response);
      expect(body.data.map((book) => book.id).sort()).toEqual([...expectedIds].sort());
      expect(body.meta.total).toBe(expectedIds.length);
    }

    const byGenre = await request(app).get(
      `/api/books?genreId=${genre1.id}&sort=publicationYear&order=asc`,
    );
    expect(bodyAs<BookListBody>(byGenre).data.map((book) => book.id)).toEqual([war.id, anna.id]);

    const byAuthor = await request(app).get(
      `/api/books?authorId=${tolstoy.id}&sort=publicationYear&order=asc`,
    );
    expect(bodyAs<BookListBody>(byAuthor).data.map((book) => book.id)).toEqual([war.id, anna.id]);

    const available = await request(app).get('/api/books?available=true');
    expect(bodyAs<BookListBody>(available).data.map((book) => book.id)).toEqual([war.id]);

    const unavailable = await request(app).get(
      '/api/books?available=false&sort=publicationYear&order=asc',
    );
    expect(bodyAs<BookListBody>(unavailable).data.map((book) => book.id)).toEqual([
      eugene.id,
      anna.id,
    ]);

    const combined = await request(app).get(`/api/books?genreId=${genre1.id}&available=true`);
    expect(bodyAs<BookListBody>(combined).data.map((book) => book.id)).toEqual([war.id]);

    const page2 = await request(app).get(
      '/api/books?page=2&limit=1&sort=publicationYear&order=asc',
    );
    expect(page2.status).toBe(200);
    const page2Body = bodyAs<BookListBody>(page2);
    expect(page2Body.data.map((book) => book.id)).toEqual([war.id]);
    expect(page2Body.meta).toEqual({ page: 2, limit: 1, total: 3, totalPages: 3 });

    const badQueries = [
      '/api/books?limit=101',
      '/api/books?genreId=bad-uuid',
      '/api/books?authorId=bad-uuid',
      '/api/books?sort=unknown',
      '/api/books?order=up',
      '/api/books?available=yes',
    ];
    for (const url of badQueries) {
      const response = await request(app).get(url);
      expectApiError(response, 400, 'VALIDATION_ERROR');
    }
  });

  it('updates a book and replaces its authors and genre in a transaction', async () => {
    const author1 = await createAuthor({ firstName: 'Лев', lastName: 'Толстой' });
    const author2 = await createAuthor({ firstName: 'Александр', lastName: 'Пушкин' });
    const genre = await createGenre({ name: 'Классика' });
    const book = await createBook({
      title: 'Старое название',
      isbn: '9780000000001',
      genreId: genre.id,
      authorIds: [author1.id],
    });
    await createCopy({ bookId: book.id, status: 'available' });
    await createBook({
      title: 'Другая книга',
      isbn: '9780000000003',
      authorIds: [author1.id],
    });

    const updated = await request(app)
      .put(`/api/books/${book.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({
        title: 'Новое название',
        isbn: '978-0-00-000000-2',
        description: 'Новое описание',
        publicationYear: 2000,
        publisher: 'Издательство',
        genreId: null,
        coverUrl: null,
        authorIds: [author2.id],
      });
    expect(updated.status).toBe(200);
    const data = bodyAs<{ data: BookDto }>(updated).data;
    expect(data).toMatchObject({
      title: 'Новое название',
      isbn: '9780000000002',
      description: 'Новое описание',
      publicationYear: 2000,
      publisher: 'Издательство',
      genre: null,
      coverUrl: null,
      availableCopies: 1,
      totalCopies: 1,
    });
    expect(data.authors.map((author) => author.id)).toEqual([author2.id]);

    const links = await query<{ author_id: string }>(
      pool,
      'SELECT author_id FROM book_authors WHERE book_id = $1',
      [book.id],
    );
    expect(links.rows.map((row) => row.author_id)).toEqual([author2.id]);

    const duplicateIsbn = await request(app)
      .put(`/api/books/${book.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({
        title: 'Новое название',
        isbn: '9780000000003',
        authorIds: [author2.id],
      });
    expectApiError(duplicateIsbn, 409, 'BOOK_ISBN_EXISTS');

    const isbnAfterRollback = await query<{ isbn: string }>(
      pool,
      'SELECT isbn FROM books WHERE id = $1',
      [book.id],
    );
    expect(isbnAfterRollback.rows[0]?.isbn).toBe('9780000000002');

    const unknown = await request(app)
      .put(`/api/books/${UNKNOWN_ID}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ title: 'Книга', authorIds: [author2.id] });
    expectApiError(unknown, 404, 'NOT_FOUND');

    const badAuthor = await request(app)
      .put(`/api/books/${book.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ title: 'Книга', authorIds: [UNKNOWN_ID] });
    expectApiError(badAuthor, 400, 'INVALID_REFERENCE');

    const badGenre = await request(app)
      .put(`/api/books/${book.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ title: 'Книга', authorIds: [author2.id], genreId: UNKNOWN_ID });
    expectApiError(badGenre, 400, 'INVALID_REFERENCE');

    const reader = await request(app)
      .put(`/api/books/${book.id}`)
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ title: 'Книга', authorIds: [author2.id] });
    expectApiError(reader, 403, 'FORBIDDEN');
  });

  it('deletes books without loan history, cascades copies and blocks history deletion', async () => {
    const author = await createAuthor();
    const emptyBook = await createBook({ title: 'Без экземпляров', authorIds: [author.id] });
    const deleteEmpty = await request(app)
      .delete(`/api/books/${emptyBook.id}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(deleteEmpty.status).toBe(204);

    const links = await query<{ count: string }>(
      pool,
      'SELECT COUNT(*)::text AS count FROM book_authors WHERE book_id = $1',
      [emptyBook.id],
    );
    expect(links.rows[0]?.count).toBe('0');

    const withCopies = await createBook({ title: 'С экземплярами без истории' });
    await createCopy({ bookId: withCopies.id, status: 'available' });
    const deleteWithCopies = await request(app)
      .delete(`/api/books/${withCopies.id}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(deleteWithCopies.status).toBe(204);

    const copiesLeft = await query<{ count: string }>(
      pool,
      'SELECT COUNT(*)::text AS count FROM book_copies WHERE book_id = $1',
      [withCopies.id],
    );
    expect(copiesLeft.rows[0]?.count).toBe('0');

    const historical = await createBook({ title: 'С историей выдач' });
    const copy = await createCopy({ bookId: historical.id, status: 'loaned' });
    const now = Date.now();
    await createLoanDirect({
      copyId: copy.id,
      readerId: readerActor.user.id,
      issuedBy: adminActor.user.id,
      status: 'returned',
      issuedAt: new Date(now - 20 * DAY_MS),
      dueAt: new Date(now - 6 * DAY_MS),
      returnedAt: new Date(now - 5 * DAY_MS),
    });

    const deleteHistorical = await request(app)
      .delete(`/api/books/${historical.id}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(deleteHistorical, 409, 'BOOK_HAS_LOAN_HISTORY');

    const stillThere = await query<{ count: string }>(
      pool,
      'SELECT COUNT(*)::text AS count FROM books WHERE id = $1',
      [historical.id],
    );
    expect(stillThere.rows[0]?.count).toBe('1');

    const unknown = await request(app)
      .delete(`/api/books/${UNKNOWN_ID}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(unknown, 404, 'NOT_FOUND');
    const badId = await request(app)
      .delete('/api/books/not-a-uuid')
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(badId, 400, 'VALIDATION_ERROR');
    const reader = await request(app)
      .delete(`/api/books/${historical.id}`)
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(reader, 403, 'FORBIDDEN');
    const noAuth = await request(app).delete(`/api/books/${historical.id}`);
    expectApiError(noAuth, 401, 'UNAUTHORIZED');
  });
});

describe('copies API', () => {
  it('creates copies as admin with unique inventory numbers and validation', async () => {
    const book = await createBook({ title: 'Книга с экземплярами' });

    const first = await request(app)
      .post(`/api/books/${book.id}/copies`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ inventoryNumber: '  INV-001  ' });
    expect(first.status).toBe(201);
    const firstCopy = bodyAs<{ data: CopyDto }>(first).data;
    expect(firstCopy).toMatchObject({
      bookId: book.id,
      inventoryNumber: 'INV-001',
      status: 'available',
      condition: 'good',
    });

    const second = await request(app)
      .post(`/api/books/${book.id}/copies`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ inventoryNumber: 'INV-002', condition: 'new' });
    expect(second.status).toBe(201);
    expect(bodyAs<{ data: CopyDto }>(second).data.condition).toBe('new');

    const duplicate = await request(app)
      .post(`/api/books/${book.id}/copies`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ inventoryNumber: 'INV-001' });
    expectApiError(duplicate, 409, 'INVENTORY_NUMBER_EXISTS');

    for (const payload of [
      {},
      { inventoryNumber: '' },
      { inventoryNumber: 'x'.repeat(51) },
      { inventoryNumber: 'INV-003', condition: 'broken' },
      { inventoryNumber: 'INV-004', extra: true },
    ]) {
      const response = await request(app)
        .post(`/api/books/${book.id}/copies`)
        .set('Authorization', bearer(adminActor.accessToken))
        .send(payload);
      expectApiError(response, 400, 'VALIDATION_ERROR');
    }

    const unknownBook = await request(app)
      .post(`/api/books/${UNKNOWN_ID}/copies`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ inventoryNumber: 'INV-010' });
    expectApiError(unknownBook, 404, 'NOT_FOUND');

    const badBookId = await request(app)
      .post('/api/books/not-a-uuid/copies')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ inventoryNumber: 'INV-011' });
    expectApiError(badBookId, 400, 'VALIDATION_ERROR');

    const reader = await request(app)
      .post(`/api/books/${book.id}/copies`)
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ inventoryNumber: 'INV-012' });
    expectApiError(reader, 403, 'FORBIDDEN');

    const noAuth = await request(app)
      .post(`/api/books/${book.id}/copies`)
      .send({ inventoryNumber: 'INV-013' });
    expectApiError(noAuth, 401, 'UNAUTHORIZED');
  });

  it('lists copies of a book sorted by inventory number with access checks', async () => {
    const book = await createBook({ title: 'Книга' });
    await createCopy({ bookId: book.id, inventoryNumber: 'INV-010' });
    await createCopy({ bookId: book.id, inventoryNumber: 'INV-002', condition: 'new' });

    const response = await request(app)
      .get(`/api/books/${book.id}/copies`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(response.status).toBe(200);
    const copies = bodyAs<{ data: CopyDto[] }>(response).data;
    expect(copies.map((copy) => copy.inventoryNumber)).toEqual(['INV-002', 'INV-010']);

    const unknownBook = await request(app)
      .get(`/api/books/${UNKNOWN_ID}/copies`)
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(unknownBook, 404, 'NOT_FOUND');

    const badBookId = await request(app)
      .get('/api/books/not-a-uuid/copies')
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(badBookId, 400, 'VALIDATION_ERROR');

    const reader = await request(app)
      .get(`/api/books/${book.id}/copies`)
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(reader, 403, 'FORBIDDEN');

    const noAuth = await request(app).get(`/api/books/${book.id}/copies`);
    expectApiError(noAuth, 401, 'UNAUTHORIZED');
  });

  it('updates copies, toggles available/written_off and protects loaned copies', async () => {
    const book = await createBook({ title: 'Книга' });
    const copy = await createCopy({ bookId: book.id, inventoryNumber: 'INV-P1' });
    await createCopy({ bookId: book.id, inventoryNumber: 'INV-OTHER' });

    const updated = await request(app)
      .patch(`/api/copies/${copy.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ inventoryNumber: 'INV-P2', condition: 'fair' });
    expect(updated.status).toBe(200);
    expect(bodyAs<{ data: CopyDto }>(updated).data).toMatchObject({
      inventoryNumber: 'INV-P2',
      condition: 'fair',
      status: 'available',
    });

    const duplicate = await request(app)
      .patch(`/api/copies/${copy.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ inventoryNumber: 'INV-OTHER' });
    expectApiError(duplicate, 409, 'INVENTORY_NUMBER_EXISTS');

    const writtenOff = await request(app)
      .patch(`/api/copies/${copy.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ status: 'written_off' });
    expect(writtenOff.status).toBe(200);
    expect(bodyAs<{ data: CopyDto }>(writtenOff).data.status).toBe('written_off');

    const backAvailable = await request(app)
      .patch(`/api/copies/${copy.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ status: 'available' });
    expect(backAvailable.status).toBe(200);
    expect(bodyAs<{ data: CopyDto }>(backAvailable).data.status).toBe('available');

    const loaned = await createCopy({
      bookId: book.id,
      status: 'loaned',
      inventoryNumber: 'INV-LOAN',
    });
    const changeLoanedStatus = await request(app)
      .patch(`/api/copies/${loaned.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ status: 'written_off' });
    expectApiError(changeLoanedStatus, 409, 'COPY_IS_LOANED');

    const conditionWhileLoaned = await request(app)
      .patch(`/api/copies/${loaned.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ condition: 'poor' });
    expect(conditionWhileLoaned.status).toBe(200);
    expect(bodyAs<{ data: CopyDto }>(conditionWhileLoaned).data).toMatchObject({
      condition: 'poor',
      status: 'loaned',
    });

    const invalidLoaned = await request(app)
      .patch(`/api/copies/${copy.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ status: 'loaned' });
    expectApiError(invalidLoaned, 400, 'VALIDATION_ERROR');

    const empty = await request(app)
      .patch(`/api/copies/${copy.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({});
    expectApiError(empty, 400, 'VALIDATION_ERROR');

    const unknown = await request(app)
      .patch(`/api/copies/${UNKNOWN_ID}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ condition: 'good' });
    expectApiError(unknown, 404, 'NOT_FOUND');

    const badId = await request(app)
      .patch('/api/copies/not-a-uuid')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ condition: 'good' });
    expectApiError(badId, 400, 'VALIDATION_ERROR');

    const reader = await request(app)
      .patch(`/api/copies/${copy.id}`)
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ condition: 'good' });
    expectApiError(reader, 403, 'FORBIDDEN');

    const noAuth = await request(app).patch(`/api/copies/${copy.id}`).send({ condition: 'good' });
    expectApiError(noAuth, 401, 'UNAUTHORIZED');
  });

  it('deletes copies without loans and protects loaned copies and history', async () => {
    const book = await createBook({ title: 'Книга' });
    const free = await createCopy({ bookId: book.id, status: 'available' });
    const deleteFree = await request(app)
      .delete(`/api/copies/${free.id}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(deleteFree.status).toBe(204);

    const loaned = await createCopy({ bookId: book.id, status: 'loaned' });
    const deleteLoaned = await request(app)
      .delete(`/api/copies/${loaned.id}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(deleteLoaned, 409, 'COPY_IS_LOANED');

    const historical = await createCopy({ bookId: book.id, status: 'available' });
    const now = Date.now();
    await createLoanDirect({
      copyId: historical.id,
      readerId: readerActor.user.id,
      issuedBy: adminActor.user.id,
      status: 'returned',
      issuedAt: new Date(now - 20 * DAY_MS),
      dueAt: new Date(now - 6 * DAY_MS),
      returnedAt: new Date(now - 5 * DAY_MS),
    });
    const deleteHistorical = await request(app)
      .delete(`/api/copies/${historical.id}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(deleteHistorical, 409, 'COPY_HAS_LOANS');

    const stillThere = await query<{ count: string }>(
      pool,
      'SELECT COUNT(*)::text AS count FROM book_copies WHERE id = $1',
      [historical.id],
    );
    expect(stillThere.rows[0]?.count).toBe('1');

    const unknown = await request(app)
      .delete(`/api/copies/${UNKNOWN_ID}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(unknown, 404, 'NOT_FOUND');
    const badId = await request(app)
      .delete('/api/copies/not-a-uuid')
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(badId, 400, 'VALIDATION_ERROR');
    const reader = await request(app)
      .delete(`/api/copies/${historical.id}`)
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(reader, 403, 'FORBIDDEN');
    const noAuth = await request(app).delete(`/api/copies/${historical.id}`);
    expectApiError(noAuth, 401, 'UNAUTHORIZED');
  });
});
