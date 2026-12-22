import { pool, withTransaction } from '../../db/pool.js';
import { AppError } from '../../shared/AppError.js';
import type { AuthorDetailsDto, AuthorDto } from '../../shared/dto.js';
import { buildPageMeta, type PageMeta } from '../../shared/pagination.js';
import type { AuthorInput, ListAuthorsQuery } from './authors.schemas.js';
import * as authorsRepository from './authors.repository.js';

export interface AuthorListResult {
  data: AuthorDto[];
  meta: PageMeta;
}

function toAuthorData(input: AuthorInput): authorsRepository.CreateAuthorData {
  return {
    firstName: input.firstName,
    lastName: input.lastName,
    bio: input.bio ?? null,
    birthYear: input.birthYear ?? null,
  };
}

export async function listAuthors(query: ListAuthorsQuery): Promise<AuthorListResult> {
  const [rows, total] = await Promise.all([
    authorsRepository.listAuthors(pool, query),
    authorsRepository.countAuthors(pool, query),
  ]);

  return {
    data: rows.map(authorsRepository.mapAuthorRow),
    meta: buildPageMeta(total, query.page, query.limit),
  };
}

export async function getAuthorDetails(id: string): Promise<AuthorDetailsDto> {
  const row = await authorsRepository.findAuthorById(pool, id);
  if (!row) {
    throw new AppError('NOT_FOUND', 404, 'Автор не найден');
  }

  const books = await authorsRepository.listBooksByAuthor(pool, id);
  return authorsRepository.mapAuthorDetails(row, books);
}

export async function createAuthor(input: AuthorInput): Promise<AuthorDto> {
  const row = await authorsRepository.insertAuthor(pool, toAuthorData(input));
  return authorsRepository.mapAuthorRow(row);
}

export async function updateAuthor(id: string, input: AuthorInput): Promise<AuthorDto> {
  const row = await authorsRepository.updateAuthor(pool, id, toAuthorData(input));
  if (!row) {
    throw new AppError('NOT_FOUND', 404, 'Автор не найден');
  }
  return authorsRepository.mapAuthorRow(row);
}

export async function deleteAuthor(id: string): Promise<void> {
  await withTransaction(async (client) => {
    const author = await authorsRepository.lockAuthorById(client, id);
    if (!author) {
      throw new AppError('NOT_FOUND', 404, 'Автор не найден');
    }

    if (await authorsRepository.authorHasBooks(client, id)) {
      throw new AppError('AUTHOR_IN_USE', 409, 'Нельзя удалить автора, связанного с книгами');
    }

    await authorsRepository.deleteAuthorById(client, id);
  });
}
