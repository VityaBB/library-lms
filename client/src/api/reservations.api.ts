import type {
  Envelope,
  MyReservationsQuery,
  Paginated,
  Reservation,
  ReservationsQuery,
} from '../types/api';
import { apiRequest, toQueryString } from './http';

export function listMyReservations(
  params: MyReservationsQuery = {},
): Promise<Paginated<Reservation>> {
  return apiRequest<Paginated<Reservation>>(`/reservations/my${toQueryString({ ...params })}`);
}

export function listReservations(params: ReservationsQuery = {}): Promise<Paginated<Reservation>> {
  return apiRequest<Paginated<Reservation>>(`/reservations${toQueryString({ ...params })}`);
}

export async function createReservation(bookId: string): Promise<Reservation> {
  const response = await apiRequest<Envelope<Reservation>>('/reservations', {
    method: 'POST',
    body: { bookId },
  });
  return response.data;
}

export async function cancelReservation(id: string): Promise<void> {
  await apiRequest<void>(`/reservations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
