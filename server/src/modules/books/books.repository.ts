import { query, type Db } from '../../db/pool.js';
import { toIsoString } from '../../shared/dates.js';
import type { AuthorDto, BookDto, GenreDto } from '../../shared/dto.js';
import { getOffset } from '../../shared/pagination.js';

type BookAuthorJson = {
  id: string;
  firstName: string;
  lastName: string;
  bio: string | null;
  birthYear: number | null;
  createdAt: string | Date;
  updatedAt: string | Date;
};

export type BookRow = {
  id: string;
  title: string;
  isbn: string | null;
  description: string | null;
  publication_year: number | null;
  publisher: string | null;
  genre_id: string | null;
  cover_url: string | null;
  created_at: Date;
  updated_at: Date;
  authors_json: BookAuthorJson[] | null;
  genre_name: string | null;
  genre_created_at: Date | null;
  genre_updated_at: Date | null;
  available_copies: number;
  total_copies: number;
};

const BOOK_FROM_SQL = `
  FROM books b
  LEFT JOIN genres g ON g.id = b.genre_id
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*) FILTER (WHERE bc.status = 'available')::int AS available_copies,
      COUNT(*)::int AS total_copies
    FROM book_copies bc
    WHERE bc.book_id = b.id
  ) c ON TRUE
`;

const BOOK_SELECT_SQL = `
  SELECT
    b.*,
    COALESCE((
      SELECT json_agg(
        json_build_object(
          'id', a.id,
          'firstName', a.first_name,
          'lastName', a.last_name,
          'bio', a.bio,
          'birthYear', a.birth_year,
          'createdAt', a.created_at,
          'updatedAt', a.updated_at
        )
        ORDER BY a.last_name, a.first_name, a.id
      )
      FROM book_authors ba
      JOIN authors a ON a.id = ba.author_id
      WHERE ba.book_id = b.id
    ), '[]'::json) AS authors_json,
    g.name AS genre_name,
    g.created_at AS genre_created_at,
    g.updated_at AS genre_updated_at,
    c.available_copies,
    c.total_copies
  ${BOOK_FROM_SQL}
`;

function mapBookAuthorJson(author: BookAuthorJson): AuthorDto {
  return {
    id: author.id,
    firstName: author.firstName,
    lastName: author.lastName,
    bio: author.bio,
    birthYear: author.birthYear,
    createdAt: toIsoString(author.createdAt),
    updatedAt: toIsoString(author.updatedAt),
  };
}

export function mapBookRow(row: BookRow): BookDto {
  let genre: GenreDto | null = null;
  if (
    row.genre_id !== null &&
    row.genre_name !== null &&
    row.genre_created_at !== null &&
    row.genre_updated_at !== null
  ) {
    genre = {
      id: row.genre_id,
      name: row.genre_name,
      createdAt: toIsoString(row.genre_created_at),
      updatedAt: toIsoString(row.genre_updated_at),
    };
  }

  return {
    id: row.id,
    title: row.title,
    isbn: row.isbn,
    description: row.description,
    publicationYear: row.publication_year,
    publisher: row.publisher,
    genre,
    coverUrl: row.cover_url,
    authors: (row.authors_json ?? []).map(mapBookAuthorJson),
    availableCopies: row.available_copies ?? 0,
    totalCopies: row.total_copies ?? 0,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

export type BookSortField = 'title' | 'publicationYear' | 'createdAt';

export interface BookListFilters {
  q?: string | undefined;
  genreId?: string | undefined;
  authorId?: string | undefined;
  available?: boolean | undefined;
  sort: BookSortField;
  order: 'asc' | 'desc';
  page: number;
  limit: number;
}

const BOOK_SORT_COLUMNS: Record<BookSortField, string> = {
  title: 'lower(b.title)',
  publicationYear: 'b.publication_year',
  createdAt: 'b.created_at',
};

function buildBookFilterSql(
  filters: Pick<BookListFilters, 'q' | 'genreId' | 'authorId' | 'available'>,
): {
  whereSql: string;
  params: unknown[];
} {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.q) {
    params.push(`%${filters.q}%`);
    const placeholder = `$${params.length}`;
    conditions.push(
      `(b.title ILIKE ${placeholder} OR COALESCE(b.isbn, '') ILIKE ${placeholder} OR EXISTS (
        SELECT 1
        FROM book_authors ba_search
        JOIN authors a_search ON a_search.id = ba_search.author_id
        WHERE ba_search.book_id = b.id
          AND (
            a_search.first_name ILIKE ${placeholder}
            OR a_search.last_name ILIKE ${placeholder}
            OR (a_search.first_name || ' ' || a_search.last_name) ILIKE ${placeholder}
            OR (a_search.last_name || ' ' || a_search.first_name) ILIKE ${placeholder}
          )
      ))`,
    );
  }

  if (filters.genreId) {
    params.push(filters.genreId);
    conditions.push(`b.genre_id = $${params.length}`);
  }

  if (filters.authorId) {
    params.push(filters.authorId);
    conditions.push(
      `EXISTS (
        SELECT 1 FROM book_authors ba_filter
        WHERE ba_filter.book_id = b.id AND ba_filter.author_id = $${params.length}
      )`,
    );
  }

  if (filters.available !== undefined) {
    conditions.push(filters.available ? 'c.available_copies > 0' : 'c.available_copies = 0');
  }

  return {
    whereSql: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

export async function listBooks(db: Db, filters: BookListFilters): Promise<BookRow[]> {
  const { whereSql, params } = buildBookFilterSql(filters);
  const sortColumn = BOOK_SORT_COLUMNS[filters.sort];
  const orderSql = filters.order === 'asc' ? 'ASC' : 'DESC';
  params.push(filters.limit, getOffset(filters));

  const result = await query<BookRow>(
    db,
    `${BOOK_SELECT_SQL}
     ${whereSql}
     ORDER BY ${sortColumn} ${orderSql} NULLS LAST, b.id ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return result.rows;
}

export async function countBooks(
  db: Db,
  filters: Pick<BookListFilters, 'q' | 'genreId' | 'authorId' | 'available'>,
): Promise<number> {
  const { whereSql, params } = buildBookFilterSql(filters);
  const result = await query<{ count: string }>(
    db,
    `SELECT COUNT(*)::text AS count ${BOOK_FROM_SQL} ${whereSql}`,
    params,
  );
  return Number(result.rows[0]?.count ?? '0');
}

export async function findBookById(db: Db, id: string): Promise<BookRow | undefined> {
  const result = await query<BookRow>(db, `${BOOK_SELECT_SQL} WHERE b.id = $1`, [id]);
  return result.rows[0];
}

export async function lockBookById(db: Db, id: string): Promise<{ id: string } | undefined> {
  const result = await query<{ id: string }>(db, 'SELECT id FROM books WHERE id = $1 FOR UPDATE', [
    id,
  ]);
  return result.rows[0];
}

export async function bookExists(db: Db, bookId: string): Promise<boolean> {
  const result = await query(db, 'SELECT 1 FROM books WHERE id = $1', [bookId]);
  return (result.rowCount ?? 0) > 0;
}

export interface BookWriteData {
  title: string;
  isbn: string | null;
  description: string | null;
  publicationYear: number | null;
  publisher: string | null;
  genreId: string | null;
  coverUrl: string | null;
}

export async function insertBook(db: Db, data: BookWriteData): Promise<string> {
  const result = await query<{ id: string }>(
    db,
    `INSERT INTO books (title, isbn, description, publication_year, publisher, genre_id, cover_url)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id`,
    [
      data.title,
      data.isbn,
      data.description,
      data.publicationYear,
      data.publisher,
      data.genreId,
      data.coverUrl,
    ],
  );
  const id = result.rows[0]?.id;
  if (!id) {
    throw new Error('Не удалось создать книгу');
  }
  return id;
}

export async function updateBookRow(db: Db, id: string, data: BookWriteData): Promise<boolean> {
  const result = await query(
    db,
    `UPDATE books
     SET title = $2,
         isbn = $3,
         description = $4,
         publication_year = $5,
         publisher = $6,
         genre_id = $7,
         cover_url = $8
     WHERE id = $1
     RETURNING id`,
    [
      id,
      data.title,
      data.isbn,
      data.description,
      data.publicationYear,
      data.publisher,
      data.genreId,
      data.coverUrl,
    ],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function deleteBookAuthors(db: Db, bookId: string): Promise<void> {
  await query(db, 'DELETE FROM book_authors WHERE book_id = $1', [bookId]);
}

export async function insertBookAuthors(
  db: Db,
  bookId: string,
  authorIds: string[],
): Promise<void> {
  await query(
    db,
    `INSERT INTO book_authors (book_id, author_id)
     SELECT $1, author_id FROM unnest($2::uuid[]) AS author_id`,
    [bookId, authorIds],
  );
}

export async function bookHasLoanHistory(db: Db, bookId: string): Promise<boolean> {
  const result = await query<{ has_history: boolean }>(
    db,
    `SELECT EXISTS (
       SELECT 1
       FROM loans l
       JOIN book_copies bc ON bc.id = l.copy_id
       WHERE bc.book_id = $1
     ) AS has_history`,
    [bookId],
  );
  return result.rows[0]?.has_history ?? false;
}

export async function deleteBookById(db: Db, id: string): Promise<void> {
  await query(db, 'DELETE FROM books WHERE id = $1', [id]);
}
