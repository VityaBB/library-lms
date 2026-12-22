import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { pool, query } from '../db/pool.js';
import type { AuthorDetailsDto, AuthorDto, GenreDto } from '../shared/dto.js';
import {
  bearer,
  bodyAs,
  createActor,
  createAuthor,
  createBook,
  createGenre,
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

interface AuthorListBody {
  data: AuthorDto[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

interface ErrorBodyWithDetails {
  error: { code: string; details: Array<{ path: string; message: string }> };
}

describe('authors API', () => {
  it('creates an author as admin, trims fields and maps nullable fields', async () => {
    const response = await request(app)
      .post('/api/authors')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({
        firstName: '  Лев  ',
        lastName: '  Толстой  ',
        bio: '  Русский писатель  ',
        birthYear: 1828,
      });

    expect(response.status).toBe(201);
    const author = bodyAs<{ data: AuthorDto }>(response).data;
    expect(author).toMatchObject({
      firstName: 'Лев',
      lastName: 'Толстой',
      bio: 'Русский писатель',
      birthYear: 1828,
    });
    expect(new Date(author.createdAt).toString()).not.toBe('Invalid Date');
    expect(new Date(author.updatedAt).toString()).not.toBe('Invalid Date');

    const minimal = await request(app)
      .post('/api/authors')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ firstName: 'Автор', lastName: 'БезБиографии' });
    expect(minimal.status).toBe(201);
    expect(bodyAs<{ data: AuthorDto }>(minimal).data).toMatchObject({
      bio: null,
      birthYear: null,
    });

    const dbResult = await query<{ first_name: string; last_name: string; bio: string | null }>(
      pool,
      "SELECT first_name, last_name, bio FROM authors WHERE last_name = 'Толстой'",
    );
    expect(dbResult.rows).toEqual([
      { first_name: 'Лев', last_name: 'Толстой', bio: 'Русский писатель' },
    ]);
  });

  it('rejects invalid author payloads and non-admin access', async () => {
    const invalidPayloads = [
      { firstName: '', lastName: 'Толстой' },
      { firstName: 'Лев', lastName: '   ' },
      { firstName: 'Лев', lastName: 'Толстой', birthYear: 999 },
      { firstName: 'Лев', lastName: 'Толстой', birthYear: 1828.5 },
      { firstName: 'Лев', lastName: 'Толстой', extra: true },
    ];

    for (const payload of invalidPayloads) {
      const response = await request(app)
        .post('/api/authors')
        .set('Authorization', bearer(adminActor.accessToken))
        .send(payload);
      expectApiError(response, 400, 'VALIDATION_ERROR');
      expect(bodyAs<ErrorBodyWithDetails>(response).error.details.length).toBeGreaterThan(0);
    }

    const noAuth = await request(app)
      .post('/api/authors')
      .send({ firstName: 'Лев', lastName: 'Толстой' });
    expectApiError(noAuth, 401, 'UNAUTHORIZED');

    const reader = await request(app)
      .post('/api/authors')
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ firstName: 'Лев', lastName: 'Толстой' });
    expectApiError(reader, 403, 'FORBIDDEN');

    const countResult = await query<{ count: string }>(
      pool,
      'SELECT COUNT(*)::text AS count FROM authors',
    );
    expect(countResult.rows[0]?.count).toBe('0');
  });

  it('lists authors with search, sorting and pagination', async () => {
    const lev = await createAuthor({ firstName: 'Лев', lastName: 'Толстой' });
    const alexey = await createAuthor({ firstName: 'Алексей', lastName: 'Толстой' });
    await createAuthor({ firstName: 'Александр', lastName: 'Пушкин' });

    const searched = await request(app).get(
      `/api/authors?q=${encodeURIComponent('толстой')}&sort=firstName&order=asc&page=1&limit=1`,
    );
    expect(searched.status).toBe(200);
    const searchedBody = bodyAs<AuthorListBody>(searched);
    expect(searchedBody.data).toHaveLength(1);
    expect(searchedBody.data[0]).toMatchObject({ firstName: 'Алексей', lastName: 'Толстой' });
    expect(searchedBody.meta).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });

    const byFullName = await request(app).get(
      `/api/authors?q=${encodeURIComponent('Лев Толстой')}`,
    );
    expect(byFullName.status).toBe(200);
    expect(bodyAs<AuthorListBody>(byFullName).data.map((author) => author.id)).toEqual([lev.id]);

    const sorted = await request(app).get('/api/authors?sort=firstName&order=desc&limit=10');
    expect(sorted.status).toBe(200);
    expect(bodyAs<AuthorListBody>(sorted).data.map((author) => author.firstName)).toEqual([
      'Лев',
      'Алексей',
      'Александр',
    ]);

    const secondPage = await request(app).get(
      '/api/authors?sort=lastName&order=asc&page=2&limit=1',
    );
    expect(secondPage.status).toBe(200);
    const secondPageBody = bodyAs<AuthorListBody>(secondPage);
    expect(secondPageBody.data).toHaveLength(1);
    expect(secondPageBody.meta).toEqual({ page: 2, limit: 1, total: 3, totalPages: 3 });
    expect(alexey.id).toBeTypeOf('string');

    const badLimit = await request(app).get('/api/authors?limit=101');
    expectApiError(badLimit, 400, 'VALIDATION_ERROR');
    const badSort = await request(app).get('/api/authors?sort=unknown');
    expectApiError(badSort, 400, 'VALIDATION_ERROR');
    const badOrder = await request(app).get('/api/authors?order=up');
    expectApiError(badOrder, 400, 'VALIDATION_ERROR');
  });

  it('returns author details with books and 404/400 for missing or invalid ids', async () => {
    const author = await createAuthor({ firstName: 'Лев', lastName: 'Толстой' });
    const book = await createBook({
      title: 'Война и мир',
      publicationYear: 1869,
      coverUrl: 'https://example.org/war.jpg',
      authorIds: [author.id],
    });

    const response = await request(app).get(`/api/authors/${author.id}`);
    expect(response.status).toBe(200);
    const details = bodyAs<{ data: AuthorDetailsDto }>(response).data;
    expect(details).toMatchObject({ id: author.id, firstName: 'Лев', lastName: 'Толстой' });
    expect(details.books).toEqual([
      {
        id: book.id,
        title: 'Война и мир',
        publicationYear: 1869,
        coverUrl: 'https://example.org/war.jpg',
      },
    ]);

    const unknown = await request(app).get('/api/authors/00000000-0000-4000-8000-000000000000');
    expectApiError(unknown, 404, 'NOT_FOUND');
    const badId = await request(app).get('/api/authors/not-a-uuid');
    expectApiError(badId, 400, 'VALIDATION_ERROR');
  });

  it('updates an author via PUT as admin and returns 404 for unknown id', async () => {
    const author = await createAuthor({
      firstName: 'Лев',
      lastName: 'Толстой',
      bio: 'Старая биография',
      birthYear: 1828,
    });

    const updated = await request(app)
      .put(`/api/authors/${author.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ firstName: 'Лев', lastName: 'Толстой', bio: 'Новая биография', birthYear: 1828 });
    expect(updated.status).toBe(200);
    expect(bodyAs<{ data: AuthorDto }>(updated).data).toMatchObject({
      firstName: 'Лев',
      lastName: 'Толстой',
      bio: 'Новая биография',
      birthYear: 1828,
    });

    const cleared = await request(app)
      .put(`/api/authors/${author.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ firstName: 'Лев', lastName: 'Толстой' });
    expect(cleared.status).toBe(200);
    expect(bodyAs<{ data: AuthorDto }>(cleared).data).toMatchObject({ bio: null, birthYear: null });

    const unknown = await request(app)
      .put('/api/authors/00000000-0000-4000-8000-000000000000')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ firstName: 'Лев', lastName: 'Толстой' });
    expectApiError(unknown, 404, 'NOT_FOUND');

    const reader = await request(app)
      .put(`/api/authors/${author.id}`)
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ firstName: 'Лев', lastName: 'Толстой' });
    expectApiError(reader, 403, 'FORBIDDEN');

    const invalid = await request(app)
      .put(`/api/authors/${author.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ firstName: '', lastName: 'Толстой' });
    expectApiError(invalid, 400, 'VALIDATION_ERROR');
  });

  it('deletes an unused author, blocks deletion of a linked author (409 AUTHOR_IN_USE)', async () => {
    const unused = await createAuthor({ firstName: 'Иван', lastName: 'Бунин' });
    const deleteUnused = await request(app)
      .delete(`/api/authors/${unused.id}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(deleteUnused.status).toBe(204);
    expect(deleteUnused.text).toBe('');

    const linked = await createAuthor({ firstName: 'Лев', lastName: 'Толстой' });
    await createBook({ title: 'Война и мир', authorIds: [linked.id] });

    const deleteLinked = await request(app)
      .delete(`/api/authors/${linked.id}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(deleteLinked, 409, 'AUTHOR_IN_USE');

    const rows = await query<{ count: string }>(
      pool,
      'SELECT COUNT(*)::text AS count FROM authors WHERE id = $1',
      [linked.id],
    );
    expect(rows.rows[0]?.count).toBe('1');

    const unknown = await request(app)
      .delete('/api/authors/00000000-0000-4000-8000-000000000000')
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(unknown, 404, 'NOT_FOUND');

    const badId = await request(app)
      .delete('/api/authors/not-a-uuid')
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(badId, 400, 'VALIDATION_ERROR');

    const reader = await request(app)
      .delete(`/api/authors/${linked.id}`)
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(reader, 403, 'FORBIDDEN');
  });
});

describe('genres API', () => {
  it('creates genres as admin, enforces case-insensitive uniqueness and lists sorted', async () => {
    const names = ['Фантастика', 'Классика', 'Детектив'];
    for (const name of names) {
      const response = await request(app)
        .post('/api/genres')
        .set('Authorization', bearer(adminActor.accessToken))
        .send({ name: `  ${name}  ` });
      expect(response.status).toBe(201);
      expect(bodyAs<{ data: GenreDto }>(response).data.name).toBe(name);
    }

    const duplicate = await request(app)
      .post('/api/genres')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ name: 'фантастика' });
    expectApiError(duplicate, 409, 'GENRE_EXISTS');

    const duplicateUpper = await request(app)
      .post('/api/genres')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ name: 'ФАНТАСТИКА' });
    expectApiError(duplicateUpper, 409, 'GENRE_EXISTS');

    const list = await request(app).get('/api/genres');
    expect(list.status).toBe(200);
    expect(bodyAs<{ data: GenreDto[] }>(list).data.map((genre) => genre.name)).toEqual([
      'Детектив',
      'Классика',
      'Фантастика',
    ]);

    const count = await query<{ count: string }>(
      pool,
      'SELECT COUNT(*)::text AS count FROM genres',
    );
    expect(count.rows[0]?.count).toBe('3');
  });

  it('validates genre input and restricts mutations to admin', async () => {
    for (const payload of [
      { name: '' },
      { name: '   ' },
      { name: 'x'.repeat(101) },
      { name: 123 },
      { name: 'Жанр', extra: 1 },
    ]) {
      const response = await request(app)
        .post('/api/genres')
        .set('Authorization', bearer(adminActor.accessToken))
        .send(payload);
      expectApiError(response, 400, 'VALIDATION_ERROR');
    }

    const noAuth = await request(app).post('/api/genres').send({ name: 'Поэзия' });
    expectApiError(noAuth, 401, 'UNAUTHORIZED');

    const reader = await request(app)
      .post('/api/genres')
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ name: 'Поэзия' });
    expectApiError(reader, 403, 'FORBIDDEN');
  });

  it('updates a genre, prevents duplicate rename, returns 404 for unknown id', async () => {
    const first = await createGenre({ name: 'Фантастика' });
    const second = await createGenre({ name: 'Классика' });

    const renamed = await request(app)
      .put(`/api/genres/${first.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ name: 'Научная фантастика' });
    expect(renamed.status).toBe(200);
    expect(bodyAs<{ data: GenreDto }>(renamed).data.name).toBe('Научная фантастика');

    const conflict = await request(app)
      .put(`/api/genres/${first.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ name: second.name.toUpperCase() });
    expectApiError(conflict, 409, 'GENRE_EXISTS');

    const unknown = await request(app)
      .put('/api/genres/00000000-0000-4000-8000-000000000000')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ name: 'Поэзия' });
    expectApiError(unknown, 404, 'NOT_FOUND');

    const badId = await request(app)
      .put('/api/genres/not-a-uuid')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ name: 'Поэзия' });
    expectApiError(badId, 400, 'VALIDATION_ERROR');

    const reader = await request(app)
      .put(`/api/genres/${first.id}`)
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ name: 'Поэзия' });
    expectApiError(reader, 403, 'FORBIDDEN');
  });

  it('deletes an unused genre and blocks deletion of a genre used by a book (409 GENRE_IN_USE)', async () => {
    const unused = await createGenre({ name: 'Поэзия' });
    const deleteUnused = await request(app)
      .delete(`/api/genres/${unused.id}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(deleteUnused.status).toBe(204);

    const used = await createGenre({ name: 'Фантастика' });
    await createBook({ title: 'Марсианские хроники', genreId: used.id });

    const deleteUsed = await request(app)
      .delete(`/api/genres/${used.id}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(deleteUsed, 409, 'GENRE_IN_USE');

    const rows = await query<{ count: string }>(
      pool,
      'SELECT COUNT(*)::text AS count FROM genres WHERE id = $1',
      [used.id],
    );
    expect(rows.rows[0]?.count).toBe('1');

    const unknown = await request(app)
      .delete('/api/genres/00000000-0000-4000-8000-000000000000')
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(unknown, 404, 'NOT_FOUND');

    const reader = await request(app)
      .delete(`/api/genres/${used.id}`)
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(reader, 403, 'FORBIDDEN');
  });
});
