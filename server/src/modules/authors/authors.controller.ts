import type { Request, Response } from 'express';
import { getValidated } from '../../middleware/validate.js';
import type { IdParam } from '../../shared/schemas.js';
import type { AuthorInput, ListAuthorsQuery } from './authors.schemas.js';
import * as authorsService from './authors.service.js';

export async function listAuthors(req: Request, res: Response): Promise<void> {
  const query = getValidated<ListAuthorsQuery>(req, 'query');
  const result = await authorsService.listAuthors(query);
  res.status(200).json(result);
}

export async function createAuthor(req: Request, res: Response): Promise<void> {
  const body = getValidated<AuthorInput>(req, 'body');
  const author = await authorsService.createAuthor(body);
  res.status(201).json({ data: author });
}

export async function getAuthor(req: Request, res: Response): Promise<void> {
  const { id } = getValidated<IdParam>(req, 'params');
  const author = await authorsService.getAuthorDetails(id);
  res.status(200).json({ data: author });
}

export async function updateAuthor(req: Request, res: Response): Promise<void> {
  const { id } = getValidated<IdParam>(req, 'params');
  const body = getValidated<AuthorInput>(req, 'body');
  const author = await authorsService.updateAuthor(id, body);
  res.status(200).json({ data: author });
}

export async function deleteAuthor(req: Request, res: Response): Promise<void> {
  const { id } = getValidated<IdParam>(req, 'params');
  await authorsService.deleteAuthor(id);
  res.status(204).send();
}
