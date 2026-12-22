import type { Request, Response } from 'express';
import { getValidated } from '../../middleware/validate.js';
import type { BookIdParam, IdParam } from '../../shared/schemas.js';
import type { CopyInput, CopyUpdateInput } from './copies.schemas.js';
import * as copiesService from './copies.service.js';

export async function listCopies(req: Request, res: Response): Promise<void> {
  const { bookId } = getValidated<BookIdParam>(req, 'params');
  const copies = await copiesService.listBookCopies(bookId);
  res.status(200).json({ data: copies });
}

export async function createCopy(req: Request, res: Response): Promise<void> {
  const { bookId } = getValidated<BookIdParam>(req, 'params');
  const body = getValidated<CopyInput>(req, 'body');
  const copy = await copiesService.createCopy(bookId, body);
  res.status(201).json({ data: copy });
}

export async function updateCopy(req: Request, res: Response): Promise<void> {
  const { id } = getValidated<IdParam>(req, 'params');
  const body = getValidated<CopyUpdateInput>(req, 'body');
  const copy = await copiesService.updateCopy(id, body);
  res.status(200).json({ data: copy });
}

export async function deleteCopy(req: Request, res: Response): Promise<void> {
  const { id } = getValidated<IdParam>(req, 'params');
  await copiesService.deleteCopy(id);
  res.status(204).send();
}
