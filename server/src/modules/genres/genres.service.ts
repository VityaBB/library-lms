import { pool, withTransaction } from '../../db/pool.js';
import { AppError } from '../../shared/AppError.js';
import type { GenreDto } from '../../shared/dto.js';
import type { GenreInput } from './genres.schemas.js';
import * as genresRepository from './genres.repository.js';

export async function listGenres(): Promise<GenreDto[]> {
  const rows = await genresRepository.listGenres(pool);
  return rows.map(genresRepository.mapGenreRow);
}

export async function createGenre(input: GenreInput): Promise<GenreDto> {
  const row = await genresRepository.insertGenre(pool, input.name);
  return genresRepository.mapGenreRow(row);
}

export async function updateGenre(id: string, input: GenreInput): Promise<GenreDto> {
  const row = await genresRepository.updateGenre(pool, id, input.name);
  if (!row) {
    throw new AppError('NOT_FOUND', 404, 'Жанр не найден');
  }
  return genresRepository.mapGenreRow(row);
}

export async function deleteGenre(id: string): Promise<void> {
  await withTransaction(async (client) => {
    const genre = await genresRepository.lockGenreById(client, id);
    if (!genre) {
      throw new AppError('NOT_FOUND', 404, 'Жанр не найден');
    }

    if (await genresRepository.genreInUse(client, id)) {
      throw new AppError('GENRE_IN_USE', 409, 'Нельзя удалить жанр, используемый книгами');
    }

    await genresRepository.deleteGenreById(client, id);
  });
}
