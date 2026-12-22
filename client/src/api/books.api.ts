import type { Book, BookInput, BooksQuery, Envelope, Paginated } from '../types/api';
import { apiRequest, toQueryString } from './http';

export function listBooks(params: BooksQuery = {}): Promise<Paginated<Book>> {
  return apiRequest<Paginated<Book>>(`/books${toQueryString({ ...params })}`);
}

export async function getBook(id: string): Promise<Book> {
  const response = await apiRequest<Envelope<Book>>(`/books/${encodeURIComponent(id)}`);
  return response.data;
}

export async function createBook(input: BookInput): Promise<Book> {
  const response = await apiRequest<Envelope<Book>>('/books', {
    method: 'POST',
    body: input,
  });
  return response.data;
}

export async function updateBook(id: string, input: BookInput): Promise<Book> {
  const response = await apiRequest<Envelope<Book>>(`/books/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: input,
  });
  return response.data;
}

export async function deleteBook(id: string): Promise<void> {
  await apiRequest<void>(`/books/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
