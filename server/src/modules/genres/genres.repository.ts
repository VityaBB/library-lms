import { query, type Db } from '../../db/pool.js';
import { toIsoString } from '../../shared/dates.js';
import type { GenreDto } from '../../shared/dto.js';

export type GenreRow = {
  id: string;
  name: string;
  created_at: Date;
  updated_at: Date;
};

export function mapGenreRow(row: GenreRow): GenreDto {
  return {
    id: row.id,
    name: row.name,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

export async function listGenres(db: Db): Promise<GenreRow[]> {
  const result = await query<GenreRow>(
    db,
    'SELECT * FROM genres ORDER BY lower(name) ASC, name ASC, id ASC',
  );
  return result.rows;
}

export async function findGenreById(db: Db, id: string): Promise<GenreRow | undefined> {
  const result = await query<GenreRow>(db, 'SELECT * FROM genres WHERE id = $1', [id]);
  return result.rows[0];
}

export async function lockGenreById(db: Db, id: string): Promise<GenreRow | undefined> {
  const result = await query<GenreRow>(db, 'SELECT * FROM genres WHERE id = $1 FOR UPDATE', [id]);
  return result.rows[0];
}

export async function insertGenre(db: Db, name: string): Promise<GenreRow> {
  const result = await query<GenreRow>(db, 'INSERT INTO genres (name) VALUES ($1) RETURNING *', [
    name,
  ]);
  const row = result.rows[0];
  if (!row) {
    throw new Error('Не удалось создать жанр');
  }
  return row;
}

export async function updateGenre(db: Db, id: string, name: string): Promise<GenreRow | undefined> {
  const result = await query<GenreRow>(
    db,
    'UPDATE genres SET name = $2 WHERE id = $1 RETURNING *',
    [id, name],
  );
  return result.rows[0];
}

export async function genreExists(db: Db, id: string): Promise<boolean> {
  const result = await query(db, 'SELECT 1 FROM genres WHERE id = $1', [id]);
  return (result.rowCount ?? 0) > 0;
}

export async function genreInUse(db: Db, id: string): Promise<boolean> {
  const result = await query<{ in_use: boolean }>(
    db,
    'SELECT EXISTS (SELECT 1 FROM books WHERE genre_id = $1) AS in_use',
    [id],
  );
  return result.rows[0]?.in_use ?? false;
}

export async function deleteGenreById(db: Db, id: string): Promise<void> {
  await query(db, 'DELETE FROM genres WHERE id = $1', [id]);
}
