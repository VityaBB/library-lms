import { http, HttpResponse } from 'msw';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Author, AuthorInput, Genre } from '../types/api';
import { mockAuthenticated } from './authMocks';
import { makeAuthor, makeGenre, makePageMeta, testAdmin } from './fixtures';
import { apiError } from './msw/handlers';
import { server } from './msw/server';
import { renderApp } from './renderApp';

const ISO_DATE = '2026-12-01T10:00:00.000Z';

describe('AdminAuthorsPage', () => {
  it('creates, edits and deletes authors and shows a conflict for a linked author', async () => {
    let authors: Author[] = [
      makeAuthor({
        id: 'author-1',
        firstName: 'Лев',
        lastName: 'Толстой',
        bio: 'Писатель',
        birthYear: 1828,
      }),
    ];
    let createdPayload: AuthorInput | null = null;
    let updatedPayload: AuthorInput | null = null;
    let deletedId: string | null = null;

    mockAuthenticated(testAdmin);
    server.use(
      http.get('/api/authors', () =>
        HttpResponse.json({ data: authors, meta: makePageMeta(authors.length) }),
      ),
      http.post('/api/authors', async ({ request }) => {
        createdPayload = (await request.json()) as AuthorInput;
        const author: Author = {
          id: 'author-2',
          firstName: createdPayload.firstName,
          lastName: createdPayload.lastName,
          bio: createdPayload.bio ?? null,
          birthYear: createdPayload.birthYear ?? null,
          createdAt: ISO_DATE,
          updatedAt: ISO_DATE,
        };
        authors = [...authors, author];
        return HttpResponse.json({ data: author }, { status: 201 });
      }),
      http.put('/api/authors/:id', async ({ request, params }) => {
        updatedPayload = (await request.json()) as AuthorInput;
        let updated: Author | undefined;
        authors = authors.map((author) => {
          if (author.id !== params.id) {
            return author;
          }
          updated = {
            ...author,
            firstName: updatedPayload?.firstName ?? author.firstName,
            lastName: updatedPayload?.lastName ?? author.lastName,
            bio: updatedPayload?.bio ?? null,
            birthYear: updatedPayload?.birthYear ?? null,
          };
          return updated;
        });
        if (!updated) {
          return HttpResponse.json({}, { status: 404 });
        }
        return HttpResponse.json({ data: updated });
      }),
      http.delete('/api/authors/:id', ({ params }) => {
        deletedId = String(params.id);
        if (params.id === 'author-1') {
          return apiError(409, 'AUTHOR_IN_USE', 'Нельзя удалить автора, связанного с книгами');
        }
        authors = authors.filter((author) => author.id !== params.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const { user } = renderApp('/admin/authors');
    expect(await screen.findByRole('heading', { name: 'Авторы' })).toBeInTheDocument();
    expect(await screen.findByText('Толстой Лев')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Добавить автора' }));
    const createDialog = await screen.findByRole('dialog');
    expect(within(createDialog).getByRole('heading', { name: 'Новый автор' })).toBeInTheDocument();
    await user.type(within(createDialog).getByLabelText('Имя'), 'Антон');
    await user.type(within(createDialog).getByLabelText('Фамилия'), 'Чехов');
    await user.type(within(createDialog).getByLabelText('Год рождения'), '1860');
    await user.type(within(createDialog).getByLabelText('Биография'), 'Писатель');
    await user.click(within(createDialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(createdPayload).toEqual({
        firstName: 'Антон',
        lastName: 'Чехов',
        bio: 'Писатель',
        birthYear: 1860,
      });
    });
    expect(await screen.findByText('Автор добавлен')).toBeInTheDocument();
    expect(await screen.findByText('Чехов Антон')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Редактировать автора Чехов Антон' }));
    const editDialog = await screen.findByRole('dialog');
    expect(
      within(editDialog).getByRole('heading', { name: 'Редактировать автора' }),
    ).toBeInTheDocument();
    const firstNameInput = within(editDialog).getByLabelText('Имя');
    expect(firstNameInput).toHaveValue('Антон');
    await user.clear(firstNameInput);
    await user.type(firstNameInput, 'Антон Павлович');
    await user.click(within(editDialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(updatedPayload).toEqual({
        firstName: 'Антон Павлович',
        lastName: 'Чехов',
        bio: 'Писатель',
        birthYear: 1860,
      });
    });
    expect(await screen.findByText('Автор обновлён')).toBeInTheDocument();
    expect(await screen.findByText('Чехов Антон Павлович')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Удалить автора Толстой Лев' }));
    const conflictDialog = await screen.findByRole('dialog');
    await user.click(within(conflictDialog).getByRole('button', { name: 'Удалить' }));
    expect(
      await screen.findByText('Нельзя удалить автора, связанного с книгами'),
    ).toBeInTheDocument();
    expect(deletedId).toBe('author-1');
    expect(screen.getByText('Толстой Лев')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Удалить автора Чехов Антон Павлович' }));
    const deleteDialog = await screen.findByRole('dialog');
    await user.click(within(deleteDialog).getByRole('button', { name: 'Удалить' }));
    expect(await screen.findByText('Автор удалён')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Чехов Антон Павлович')).not.toBeInTheDocument();
    });
    expect(deletedId).toBe('author-2');
  }, 15000);
});

describe('AdminGenresPage', () => {
  it('creates, edits, deletes genres and shows a conflict for a genre in use', async () => {
    let genres: Genre[] = [makeGenre({ id: 'genre-1', name: 'Классика' })];
    let createdPayload: unknown;
    let updatedPayload: unknown;

    mockAuthenticated(testAdmin);
    server.use(
      http.get('/api/genres', () => HttpResponse.json({ data: genres })),
      http.post('/api/genres', async ({ request }) => {
        createdPayload = await request.json();
        const genre: Genre = {
          id: 'genre-2',
          name: (createdPayload as { name: string }).name,
          createdAt: ISO_DATE,
          updatedAt: ISO_DATE,
        };
        genres = [...genres, genre];
        return HttpResponse.json({ data: genre }, { status: 201 });
      }),
      http.put('/api/genres/:id', async ({ request, params }) => {
        updatedPayload = await request.json();
        const name = (updatedPayload as { name: string }).name;
        genres = genres.map((genre) => (genre.id === params.id ? { ...genre, name } : genre));
        const updated = genres.find((genre) => genre.id === params.id);
        if (!updated) {
          return HttpResponse.json({}, { status: 404 });
        }
        return HttpResponse.json({ data: updated });
      }),
      http.delete('/api/genres/:id', ({ params }) => {
        if (params.id === 'genre-1') {
          return apiError(409, 'GENRE_IN_USE', 'Нельзя удалить жанр, используемый книгами');
        }
        genres = genres.filter((genre) => genre.id !== params.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const { user } = renderApp('/admin/genres');
    expect(await screen.findByRole('heading', { name: 'Жанры' })).toBeInTheDocument();
    expect(await screen.findByText('Классика')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Добавить жанр' }));
    const createDialog = await screen.findByRole('dialog');
    await user.type(within(createDialog).getByLabelText('Название жанра'), 'Поэзия');
    await user.click(within(createDialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(createdPayload).toEqual({ name: 'Поэзия' });
    });
    expect(await screen.findByText('Жанр добавлен')).toBeInTheDocument();
    expect(await screen.findByText('Поэзия')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Редактировать жанр Поэзия' }));
    const editDialog = await screen.findByRole('dialog');
    const nameInput = within(editDialog).getByLabelText('Название жанра');
    expect(nameInput).toHaveValue('Поэзия');
    await user.clear(nameInput);
    await user.type(nameInput, 'Современная поэзия');
    await user.click(within(editDialog).getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      expect(updatedPayload).toEqual({ name: 'Современная поэзия' });
    });
    expect(await screen.findByText('Жанр обновлён')).toBeInTheDocument();
    expect(await screen.findByText('Современная поэзия')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Удалить жанр Классика' }));
    const conflictDialog = await screen.findByRole('dialog');
    await user.click(within(conflictDialog).getByRole('button', { name: 'Удалить' }));
    expect(
      await screen.findByText('Нельзя удалить жанр, используемый книгами'),
    ).toBeInTheDocument();
    expect(screen.getByText('Классика')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Удалить жанр Современная поэзия' }));
    const deleteDialog = await screen.findByRole('dialog');
    await user.click(within(deleteDialog).getByRole('button', { name: 'Удалить' }));
    expect(await screen.findByText('Жанр удалён')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Современная поэзия')).not.toBeInTheDocument();
    });
  }, 15000);
});
