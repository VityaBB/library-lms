import type { Author, AuthorInput, AuthorsQuery, Envelope, Paginated } from '../types/api';
import { apiRequest, toQueryString } from './http';

export function listAuthors(params: AuthorsQuery = {}): Promise<Paginated<Author>> {
  return apiRequest<Paginated<Author>>(`/authors${toQueryString({ ...params })}`);
}

export async function createAuthor(input: AuthorInput): Promise<Author> {
  const response = await apiRequest<Envelope<Author>>('/authors', {
    method: 'POST',
    body: input,
  });
  return response.data;
}

export async function updateAuthor(id: string, input: AuthorInput): Promise<Author> {
  const response = await apiRequest<Envelope<Author>>(`/authors/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: input,
  });
  return response.data;
}

export async function deleteAuthor(id: string): Promise<void> {
  await apiRequest<void>(`/authors/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
