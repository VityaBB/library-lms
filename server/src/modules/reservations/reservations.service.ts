import { pool, withTransaction } from '../../db/pool.js';
import { AppError } from '../../shared/AppError.js';
import type { ReservationDto } from '../../shared/dto.js';
import { buildPageMeta, type PageMeta } from '../../shared/pagination.js';
import type { PublicUser } from '../../shared/user.js';
import * as booksRepository from '../books/books.repository.js';
import type {
  CreateReservationInput,
  ListMyReservationsQuery,
  ListReservationsQuery,
} from './reservations.schemas.js';
import * as reservationsRepository from './reservations.repository.js';

export interface ReservationListResult {
  data: ReservationDto[];
  meta: PageMeta;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const RESERVATION_DAYS = 7;

export async function createReservation(
  user: PublicUser,
  input: CreateReservationInput,
): Promise<ReservationDto> {
  return withTransaction(async (client) => {
    await reservationsRepository.expireOverdueReservations(client);

    const lockedBook = await booksRepository.lockBookById(client, input.bookId);
    if (!lockedBook) {
      throw new AppError('NOT_FOUND', 404, 'Книга не найдена');
    }

    if (await reservationsRepository.readerHasActiveLoanForBook(client, user.id, input.bookId)) {
      throw new AppError('BOOK_ALREADY_LOANED_BY_READER', 409, 'Книга уже выдана этому читателю');
    }

    const availableCopies = await reservationsRepository.countAvailableCopiesForBook(
      client,
      input.bookId,
    );
    if (availableCopies > 0) {
      throw new AppError(
        'RESERVATION_NOT_NEEDED',
        409,
        'У книги есть доступные экземпляры — бронирование не требуется',
      );
    }

    if (await reservationsRepository.hasActiveReservation(client, input.bookId, user.id)) {
      throw new AppError('RESERVATION_EXISTS', 409, 'У вас уже есть активная бронь этой книги');
    }

    const expiresAt = new Date(Date.now() + RESERVATION_DAYS * DAY_MS);
    const reservationId = await reservationsRepository.insertReservation(client, {
      bookId: input.bookId,
      readerId: user.id,
      expiresAt,
    });

    const row = await reservationsRepository.findReservationById(client, reservationId);
    if (!row) {
      throw new Error('Не удалось получить созданную бронь');
    }
    return reservationsRepository.mapReservationRow(row);
  });
}

export async function listMyReservations(
  user: PublicUser,
  query: ListMyReservationsQuery,
): Promise<ReservationListResult> {
  await reservationsRepository.expireOverdueReservations(pool);

  const filters = {
    readerId: user.id,
    status: query.status,
    order: 'desc' as const,
    page: query.page,
    limit: query.limit,
  };
  const [rows, total] = await Promise.all([
    reservationsRepository.listReservations(pool, filters),
    reservationsRepository.countReservations(pool, filters),
  ]);

  return {
    data: rows.map(reservationsRepository.mapReservationRow),
    meta: buildPageMeta(total, query.page, query.limit),
  };
}

export async function listReservations(
  query: ListReservationsQuery,
): Promise<ReservationListResult> {
  await reservationsRepository.expireOverdueReservations(pool);

  const filters = {
    bookId: query.bookId,
    status: query.status,
    order: 'asc' as const,
    page: query.page,
    limit: query.limit,
  };
  const [rows, total] = await Promise.all([
    reservationsRepository.listReservations(pool, filters),
    reservationsRepository.countReservations(pool, filters),
  ]);

  return {
    data: rows.map(reservationsRepository.mapReservationRow),
    meta: buildPageMeta(total, query.page, query.limit),
  };
}

export async function cancelReservation(user: PublicUser, id: string): Promise<void> {
  // Истечение фиксируем отдельной автокоммит-транзакцией, чтобы оно сохранилось даже при отказе отмены.
  await reservationsRepository.expireOverdueReservations(pool);

  await withTransaction(async (client) => {
    const reservation = await reservationsRepository.findReservationRowForUpdate(client, id);
    if (!reservation) {
      throw new AppError('NOT_FOUND', 404, 'Бронь не найдена');
    }

    if (user.role !== 'admin' && reservation.reader_id !== user.id) {
      throw new AppError('FORBIDDEN', 403, 'Нельзя отменить чужую бронь');
    }

    if (reservation.status !== 'active') {
      throw new AppError('RESERVATION_NOT_ACTIVE', 409, 'Бронь уже не активна');
    }

    await reservationsRepository.cancelReservationRow(client, id);
  });
}
