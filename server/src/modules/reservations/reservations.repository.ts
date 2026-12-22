import { query, type Db } from '../../db/pool.js';
import { toIsoString } from '../../shared/dates.js';
import type { ReservationDto, ReservationStatus } from '../../shared/dto.js';
import { getOffset } from '../../shared/pagination.js';

export type ReservationRow = {
  id: string;
  book_id: string;
  reader_id: string;
  fulfilled_loan_id: string | null;
  status: ReservationStatus;
  created_at: Date;
  expires_at: Date;
  book_title: string;
  book_publication_year: number | null;
  book_cover_url: string | null;
  reader_full_name: string;
  reader_email: string;
  ready_for_pickup: boolean;
};

export type ReservationBaseRow = {
  id: string;
  book_id: string;
  reader_id: string;
  fulfilled_loan_id: string | null;
  status: ReservationStatus;
  created_at: Date;
  expires_at: Date;
  updated_at: Date;
};

const RESERVATION_SELECT_SQL = `
  SELECT
    r.id,
    r.book_id,
    r.reader_id,
    r.fulfilled_loan_id,
    r.status,
    r.created_at,
    r.expires_at,
    b.title AS book_title,
    b.publication_year AS book_publication_year,
    b.cover_url AS book_cover_url,
    u.full_name AS reader_full_name,
    u.email AS reader_email,
    (
      r.status = 'active'
      AND r.expires_at > now()
      AND EXISTS (
        SELECT 1 FROM book_copies bc
        WHERE bc.book_id = r.book_id AND bc.status = 'available'
      )
    ) AS ready_for_pickup
  FROM reservations r
  JOIN books b ON b.id = r.book_id
  JOIN users u ON u.id = r.reader_id
`;

export function mapReservationRow(row: ReservationRow): ReservationDto {
  return {
    id: row.id,
    bookId: row.book_id,
    readerId: row.reader_id,
    fulfilledLoanId: row.fulfilled_loan_id,
    status: row.status,
    createdAt: toIsoString(row.created_at),
    expiresAt: toIsoString(row.expires_at),
    readyForPickup: row.ready_for_pickup,
    book: {
      id: row.book_id,
      title: row.book_title,
      publicationYear: row.book_publication_year,
      coverUrl: row.book_cover_url,
    },
    reader: { id: row.reader_id, fullName: row.reader_full_name, email: row.reader_email },
  };
}

export interface ReservationListFilters {
  readerId?: string | undefined;
  bookId?: string | undefined;
  status?: ReservationStatus | undefined;
  order: 'asc' | 'desc';
  page: number;
  limit: number;
}

function buildReservationFilterSql(
  filters: Pick<ReservationListFilters, 'readerId' | 'bookId' | 'status'>,
): { whereSql: string; params: unknown[] } {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.readerId) {
    params.push(filters.readerId);
    conditions.push(`r.reader_id = $${params.length}`);
  }
  if (filters.bookId) {
    params.push(filters.bookId);
    conditions.push(`r.book_id = $${params.length}`);
  }
  if (filters.status) {
    params.push(filters.status);
    conditions.push(`r.status = $${params.length}`);
  }

  return {
    whereSql: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

export async function listReservations(
  db: Db,
  filters: ReservationListFilters,
): Promise<ReservationRow[]> {
  const { whereSql, params } = buildReservationFilterSql(filters);
  const orderSql = filters.order === 'asc' ? 'ASC' : 'DESC';
  params.push(filters.limit, getOffset(filters));

  const result = await query<ReservationRow>(
    db,
    `${RESERVATION_SELECT_SQL}
     ${whereSql}
     ORDER BY r.created_at ${orderSql}, r.id ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return result.rows;
}

export async function countReservations(
  db: Db,
  filters: Pick<ReservationListFilters, 'readerId' | 'bookId' | 'status'>,
): Promise<number> {
  const { whereSql, params } = buildReservationFilterSql(filters);
  const result = await query<{ count: string }>(
    db,
    `SELECT COUNT(*)::text AS count FROM reservations r ${whereSql}`,
    params,
  );
  return Number(result.rows[0]?.count ?? '0');
}

export async function findReservationById(db: Db, id: string): Promise<ReservationRow | undefined> {
  const result = await query<ReservationRow>(db, `${RESERVATION_SELECT_SQL} WHERE r.id = $1`, [id]);
  return result.rows[0];
}

export async function findReservationRowForUpdate(
  db: Db,
  id: string,
): Promise<ReservationBaseRow | undefined> {
  const result = await query<ReservationBaseRow>(
    db,
    'SELECT * FROM reservations WHERE id = $1 FOR UPDATE',
    [id],
  );
  return result.rows[0];
}

/** Активные неистёкшие брони читателя (для карточки пользователя). */
export async function listActiveReservationsByReader(
  db: Db,
  readerId: string,
): Promise<ReservationDto[]> {
  const result = await query<ReservationRow>(
    db,
    `${RESERVATION_SELECT_SQL}
     WHERE r.reader_id = $1 AND r.status = 'active' AND r.expires_at > now()
     ORDER BY r.created_at DESC`,
    [readerId],
  );
  return result.rows.map(mapReservationRow);
}

/** Ленивое истечение: активные брони с истёкшим сроком переводится в expired. */
export async function expireOverdueReservations(db: Db): Promise<number> {
  const result = await query(
    db,
    "UPDATE reservations SET status = 'expired' WHERE status = 'active' AND expires_at <= now()",
  );
  return result.rowCount ?? 0;
}

export interface InsertReservationInput {
  bookId: string;
  readerId: string;
  expiresAt: Date;
}

export async function insertReservation(db: Db, input: InsertReservationInput): Promise<string> {
  const result = await query<{ id: string }>(
    db,
    `INSERT INTO reservations (book_id, reader_id, expires_at)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [input.bookId, input.readerId, input.expiresAt],
  );
  const id = result.rows[0]?.id;
  if (!id) {
    throw new Error('Не удалось создать бронь');
  }
  return id;
}

export async function cancelReservationRow(db: Db, id: string): Promise<void> {
  await query(db, "UPDATE reservations SET status = 'cancelled' WHERE id = $1", [id]);
}

export async function markReservationFulfilled(
  db: Db,
  reservationId: string,
  loanId: string,
): Promise<void> {
  await query(
    db,
    "UPDATE reservations SET status = 'fulfilled', fulfilled_loan_id = $2 WHERE id = $1",
    [reservationId, loanId],
  );
}

export async function findActiveReservationIdForReaderBookForUpdate(
  db: Db,
  bookId: string,
  readerId: string,
): Promise<string | undefined> {
  const result = await query<{ id: string }>(
    db,
    `SELECT id FROM reservations
     WHERE book_id = $1 AND reader_id = $2 AND status = 'active' AND expires_at > now()
     ORDER BY created_at ASC
     LIMIT 1
     FOR UPDATE`,
    [bookId, readerId],
  );
  return result.rows[0]?.id;
}

export async function countAvailableCopiesForBook(db: Db, bookId: string): Promise<number> {
  const result = await query<{ count: number }>(
    db,
    `SELECT COUNT(*)::int AS count FROM book_copies WHERE book_id = $1 AND status = 'available'`,
    [bookId],
  );
  return result.rows[0]?.count ?? 0;
}

export async function readerHasActiveLoanForBook(
  db: Db,
  readerId: string,
  bookId: string,
): Promise<boolean> {
  const result = await query<{ has_loan: boolean }>(
    db,
    `SELECT EXISTS (
       SELECT 1
       FROM loans l
       JOIN book_copies c ON c.id = l.copy_id
       WHERE c.book_id = $2 AND l.reader_id = $1 AND l.status = 'active'
     ) AS has_loan`,
    [readerId, bookId],
  );
  return result.rows[0]?.has_loan ?? false;
}

export async function hasActiveReservation(
  db: Db,
  bookId: string,
  readerId: string,
): Promise<boolean> {
  const result = await query<{ has_reservation: boolean }>(
    db,
    `SELECT EXISTS (
       SELECT 1 FROM reservations
       WHERE book_id = $1 AND reader_id = $2 AND status = 'active'
     ) AS has_reservation`,
    [bookId, readerId],
  );
  return result.rows[0]?.has_reservation ?? false;
}

export async function hasActiveReservationByOtherReader(
  db: Db,
  bookId: string,
  readerId: string,
): Promise<boolean> {
  const result = await query<{ reserved: boolean }>(
    db,
    `SELECT EXISTS (
       SELECT 1 FROM reservations
       WHERE book_id = $1 AND reader_id <> $2 AND status = 'active' AND expires_at > now()
     ) AS reserved`,
    [bookId, readerId],
  );
  return result.rows[0]?.reserved ?? false;
}
