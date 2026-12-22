import { pool, withTransaction, type Db } from '../../db/pool.js';
import { AppError } from '../../shared/AppError.js';
import type { BookDto } from '../../shared/dto.js';
import { buildPageMeta, type PageMeta } from '../../shared/pagination.js';
import * as authorsRepository from '../authors/authors.repository.js';
import * as genresRepository from '../genres/genres.repository.js';
import type { BookInput, ListBooksQuery } from './books.schemas.js';
import * as booksRepository from './books.repository.js';

export interface BookListResult {
  data: BookDto[];
  meta: PageMeta;
}

const ISBN_PATTERN = /^(?:[0-9]{9}[0-9X]|[0-9]{13})$/;

export function normalizeIsbn(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) {
    return null;
  }

  const normalized = raw.replace(/[\s-]/g, '').toUpperCase();
  if (normalized === '') {
    return null;
  }

  if (!ISBN_PATTERN.test(normalized)) {
    throw new AppError('VALIDATION_ERROR', 400, 'Некорректный формат ISBN', [
      {
        path: 'isbn',
        message: 'ISBN-10 должен содержать 9 цифр и цифру или X, ISBN-13 — 13 цифр',
      },
    ]);
  }

  return normalized;
}

function toBookWriteData(input: BookInput): booksRepository.BookWriteData {
  return {
    title: input.title,
    isbn: normalizeIsbn(input.isbn),
    description: input.description?.trim() ? input.description.trim() : null,
    publicationYear: input.publicationYear ?? null,
    publisher: input.publisher?.trim() ? input.publisher.trim() : null,
    genreId: input.genreId ?? null,
    coverUrl: input.coverUrl ?? null,
  };
}

async function validateReferences(
  db: Db,
  authorIds: string[],
  genreId: string | null,
): Promise<void> {
  const existingAuthorIds = await authorsRepository.findExistingAuthorIds(db, authorIds);
  if (existingAuthorIds.length !== authorIds.length) {
    throw new AppError('INVALID_REFERENCE', 400, 'Один или несколько авторов не найдены');
  }

  if (genreId !== null) {
    const genreExists = await genresRepository.genreExists(db, genreId);
    if (!genreExists) {
      throw new AppError('INVALID_REFERENCE', 400, 'Жанр не найден');
    }
  }
}

export async function listBooks(query: ListBooksQuery): Promise<BookListResult> {
  const [rows, total] = await Promise.all([
    booksRepository.listBooks(pool, query),
    booksRepository.countBooks(pool, query),
  ]);

  return {
    data: rows.map(booksRepository.mapBookRow),
    meta: buildPageMeta(total, query.page, query.limit),
  };
}

export async function getBookById(id: string): Promise<BookDto> {
  const row = await booksRepository.findBookById(pool, id);
  if (!row) {
    throw new AppError('NOT_FOUND', 404, 'Книга не найдена');
  }
  return booksRepository.mapBookRow(row);
}

export async function createBook(input: BookInput): Promise<BookDto> {
  const data = toBookWriteData(input);

  return withTransaction(async (client) => {
    await validateReferences(client, input.authorIds, data.genreId);

    const bookId = await booksRepository.insertBook(client, data);
    await booksRepository.insertBookAuthors(client, bookId, input.authorIds);

    const row = await booksRepository.findBookById(client, bookId);
    if (!row) {
      throw new Error('Не удалось получить созданную книгу');
    }
    return booksRepository.mapBookRow(row);
  });
}

export async function updateBook(id: string, input: BookInput): Promise<BookDto> {
  const data = toBookWriteData(input);

  return withTransaction(async (client) => {
    const locked = await booksRepository.lockBookById(client, id);
    if (!locked) {
      throw new AppError('NOT_FOUND', 404, 'Книга не найдена');
    }

    await validateReferences(client, input.authorIds, data.genreId);
    await booksRepository.updateBookRow(client, id, data);
    await booksRepository.deleteBookAuthors(client, id);
    await booksRepository.insertBookAuthors(client, id, input.authorIds);

    const row = await booksRepository.findBookById(client, id);
    if (!row) {
      throw new Error('Не удалось получить обновлённую книгу');
    }
    return booksRepository.mapBookRow(row);
  });
}

export async function deleteBook(id: string): Promise<void> {
  await withTransaction(async (client) => {
    const locked = await booksRepository.lockBookById(client, id);
    if (!locked) {
      throw new AppError('NOT_FOUND', 404, 'Книга не найдена');
    }

    if (await booksRepository.bookHasLoanHistory(client, id)) {
      throw new AppError(
        'BOOK_HAS_LOAN_HISTORY',
        409,
        'Нельзя удалить книгу, по экземплярам которой есть история выдач',
      );
    }

    await booksRepository.deleteBookById(client, id);
  });
}
