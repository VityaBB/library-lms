import type { Request, Response } from 'express';
import { getValidated } from '../../middleware/validate.js';
import type { IdParam } from '../../shared/schemas.js';
import type { GenreInput } from './genres.schemas.js';
import * as genresService from './genres.service.js';

export async function listGenres(_req: Request, res: Response): Promise<void> {
  const genres = await genresService.listGenres();
  res.status(200).json({ data: genres });
}

export async function createGenre(req: Request, res: Response): Promise<void> {
  const body = getValidated<GenreInput>(req, 'body');
  const genre = await genresService.createGenre(body);
  res.status(201).json({ data: genre });
}

export async function updateGenre(req: Request, res: Response): Promise<void> {
  const { id } = getValidated<IdParam>(req, 'params');
  const body = getValidated<GenreInput>(req, 'body');
  const genre = await genresService.updateGenre(id, body);
  res.status(200).json({ data: genre });
}

export async function deleteGenre(req: Request, res: Response): Promise<void> {
  const { id } = getValidated<IdParam>(req, 'params');
  await genresService.deleteGenre(id);
  res.status(204).send();
}
