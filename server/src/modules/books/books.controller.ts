import type { Request, Response } from 'express';
import { getValidated } from '../../middleware/validate.js';
import type { IdParam } from '../../shared/schemas.js';
import type { BookInput, ListBooksQuery } from './books.schemas.js';
import * as booksService from './books.service.js';

export async function listBooks(req: Request, res: Response): Promise<void> {
  const query = getValidated<ListBooksQuery>(req, 'query');
  const result = await booksService.listBooks(query);
  res.status(200).json(result);
}

export async function createBook(req: Request, res: Response): Promise<void> {
  const body = getValidated<BookInput>(req, 'body');
  const book = await booksService.createBook(body);
  res.status(201).json({ data: book });
}

export async function getBook(req: Request, res: Response): Promise<void> {
  const { id } = getValidated<IdParam>(req, 'params');
  const book = await booksService.getBookById(id);
  res.status(200).json({ data: book });
}

export async function updateBook(req: Request, res: Response): Promise<void> {
  const { id } = getValidated<IdParam>(req, 'params');
  const body = getValidated<BookInput>(req, 'body');
  const book = await booksService.updateBook(id, body);
  res.status(200).json({ data: book });
}

export async function deleteBook(req: Request, res: Response): Promise<void> {
  const { id } = getValidated<IdParam>(req, 'params');
  await booksService.deleteBook(id);
  res.status(204).send();
}
