import type { Envelope, Genre, GenreInput, ListEnvelope } from '../types/api';
import { apiRequest } from './http';

export async function listGenres(): Promise<Genre[]> {
  const response = await apiRequest<ListEnvelope<Genre>>('/genres');
  return response.data;
}

export async function createGenre(input: GenreInput): Promise<Genre> {
  const response = await apiRequest<Envelope<Genre>>('/genres', {
    method: 'POST',
    body: input,
  });
  return response.data;
}

export async function updateGenre(id: string, input: GenreInput): Promise<Genre> {
  const response = await apiRequest<Envelope<Genre>>(`/genres/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: input,
  });
  return response.data;
}

export async function deleteGenre(id: string): Promise<void> {
  await apiRequest<void>(`/genres/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
