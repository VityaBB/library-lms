import type { Copy, CopyInput, CopyUpdateInput, Envelope, ListEnvelope } from '../types/api';
import { apiRequest } from './http';

export async function listBookCopies(bookId: string): Promise<Copy[]> {
  const response = await apiRequest<ListEnvelope<Copy>>(
    `/books/${encodeURIComponent(bookId)}/copies`,
  );
  return response.data;
}

export async function createBookCopy(bookId: string, input: CopyInput): Promise<Copy> {
  const response = await apiRequest<Envelope<Copy>>(`/books/${encodeURIComponent(bookId)}/copies`, {
    method: 'POST',
    body: input,
  });
  return response.data;
}

export async function updateCopy(id: string, input: CopyUpdateInput): Promise<Copy> {
  const response = await apiRequest<Envelope<Copy>>(`/copies/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: input,
  });
  return response.data;
}

export async function deleteCopy(id: string): Promise<void> {
  await apiRequest<void>(`/copies/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
