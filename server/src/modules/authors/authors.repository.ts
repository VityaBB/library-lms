import { query, type Db } from '../../db/pool.js';
import { toIsoString } from '../../shared/dates.js';
import type { AuthorDetailsDto, AuthorDto, BookSummaryDto } from '../../shared/dto.js';
import { getOffset } from '../../shared/pagination.js';

export type AuthorRow = {
  id: string;
  first_name: string;
  last_name: string;
  bio: string | null;
  birth_year: number | null;
  created_at: Date;
  updated_at: Date;
};

export function mapAuthorRow(row: AuthorRow): AuthorDto {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    bio: row.bio,
    birthYear: row.birth_year,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

export function mapAuthorDetails(row: AuthorRow, books: BookSummaryDto[]): AuthorDetailsDto {
  return { ...mapAuthorRow(row), books };
}

export interface CreateAuthorData {
  firstName: string;
  lastName: string;
  bio: string | null;
  birthYear: number | null;
}

export type AuthorSortField = 'lastName' | 'firstName';

export interface AuthorListFilters {
  q?: string | undefined;
  sort: AuthorSortField;
  order: 'asc' | 'desc';
  page: number;
  limit: number;
}

const AUTHOR_SORT_COLUMNS: Record<AuthorSortField, string> = {
  lastName: 'last_name',
  firstName: 'first_name',
};

function buildAuthorFilterSql(filters: Pick<AuthorListFilters, 'q'>): {
  whereSql: string;
  params: unknown[];
} {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.q) {
    params.push(`%${filters.q}%`);
    const placeholder = `$${params.length}`;
    conditions.push(
      `(first_name ILIKE ${placeholder} OR last_name ILIKE ${placeholder} ` +
        `OR (first_name || ' ' || last_name) ILIKE ${placeholder} ` +
        `OR (last_name || ' ' || first_name) ILIKE ${placeholder})`,
    );
  }

  return {
    whereSql: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

export async function listAuthors(db: Db, filters: AuthorListFilters): Promise<AuthorRow[]> {
  const { whereSql, params } = buildAuthorFilterSql(filters);
  const sortColumn = AUTHOR_SORT_COLUMNS[filters.sort];
  const orderSql = filters.order === 'asc' ? 'ASC' : 'DESC';
  params.push(filters.limit, getOffset(filters));

  const result = await query<AuthorRow>(
    db,
    `SELECT * FROM authors
     ${whereSql}
     ORDER BY ${sortColumn} ${orderSql}, id ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return result.rows;
}

export async function countAuthors(db: Db, filters: Pick<AuthorListFilters, 'q'>): Promise<number> {
  const { whereSql, params } = buildAuthorFilterSql(filters);
  const result = await query<{ count: string }>(
    db,
    `SELECT COUNT(*)::text AS count FROM authors ${whereSql}`,
    params,
  );
  return Number(result.rows[0]?.count ?? '0');
}

export async function findAuthorById(db: Db, id: string): Promise<AuthorRow | undefined> {
  const result = await query<AuthorRow>(db, 'SELECT * FROM authors WHERE id = $1', [id]);
  return result.rows[0];
}

export async function lockAuthorById(db: Db, id: string): Promise<AuthorRow | undefined> {
  const result = await query<AuthorRow>(db, 'SELECT * FROM authors WHERE id = $1 FOR UPDATE', [id]);
  return result.rows[0];
}

export async function insertAuthor(db: Db, data: CreateAuthorData): Promise<AuthorRow> {
  const result = await query<AuthorRow>(
    db,
    `INSERT INTO authors (first_name, last_name, bio, birth_year)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [data.firstName, data.lastName, data.bio, data.birthYear],
  );
  const row = result.rows[0];
  if (!row) {
    throw new Error('Не удалось создать автора');
  }
  return row;
}

export async function updateAuthor(
  db: Db,
  id: string,
  data: CreateAuthorData,
): Promise<AuthorRow | undefined> {
  const result = await query<AuthorRow>(
    db,
    `UPDATE authors
     SET first_name = $2, last_name = $3, bio = $4, birth_year = $5
     WHERE id = $1
     RETURNING *`,
    [id, data.firstName, data.lastName, data.bio, data.birthYear],
  );
  return result.rows[0];
}

export async function authorHasBooks(db: Db, authorId: string): Promise<boolean> {
  const result = await query<{ has_books: boolean }>(
    db,
    'SELECT EXISTS (SELECT 1 FROM book_authors WHERE author_id = $1) AS has_books',
    [authorId],
  );
  return result.rows[0]?.has_books ?? false;
}

export async function deleteAuthorById(db: Db, id: string): Promise<void> {
  await query(db, 'DELETE FROM authors WHERE id = $1', [id]);
}

export async function findExistingAuthorIds(db: Db, authorIds: string[]): Promise<string[]> {
  if (authorIds.length === 0) {
    return [];
  }
  const result = await query<{ id: string }>(
    db,
    'SELECT id FROM authors WHERE id = ANY($1::uuid[])',
    [authorIds],
  );
  return result.rows.map((row) => row.id);
}

export async function listBooksByAuthor(db: Db, authorId: string): Promise<BookSummaryDto[]> {
  const result = await query<{
    id: string;
    title: string;
    publication_year: number | null;
    cover_url: string | null;
  }>(
    db,
    `SELECT b.id, b.title, b.publication_year, b.cover_url
     FROM books b
     JOIN book_authors ba ON ba.book_id = b.id
     WHERE ba.author_id = $1
     ORDER BY b.title ASC, b.id ASC`,
    [authorId],
  );

  return result.rows.map((row) => ({
    id: row.id,
    title: row.title,
    publicationYear: row.publication_year,
    coverUrl: row.cover_url,
  }));
}
