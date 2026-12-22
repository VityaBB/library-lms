import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { pool, query } from '../db/pool.js';
import type { CopyStatus, ReportSummaryDto, ReservationDto } from '../shared/dto.js';
import {
  bearer,
  bodyAs,
  createActor,
  createBook,
  createCopy,
  createLoanDirect,
  createReservationDirect,
  expectApiError,
  type Actor,
} from './helpers.js';

const app = createApp();
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

let adminActor: Actor;
let readerActor: Actor;
let otherReaderActor: Actor;

beforeEach(async () => {
  adminActor = await createActor(app, {
    role: 'admin',
    email: 'admin@example.com',
    fullName: 'Администратор',
  });
  readerActor = await createActor(app, {
    role: 'reader',
    email: 'reader@example.com',
    fullName: 'Читатель',
  });
  otherReaderActor = await createActor(app, {
    role: 'reader',
    email: 'other@example.com',
    fullName: 'Другой Читатель',
  });
});

interface ReservationListBody {
  data: ReservationDto[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

async function createBookWithCopy(
  options: {
    title?: string;
    status?: CopyStatus;
  } = {},
): Promise<{ bookId: string; copyId: string }> {
  const book = await createBook({ title: options.title ?? 'Книга' });
  const copy = await createCopy({ bookId: book.id, status: options.status ?? 'loaned' });
  return { bookId: book.id, copyId: copy.id };
}

function reserve(actor: Actor, payload: { bookId: string }): request.Test {
  return request(app)
    .post('/api/reservations')
    .set('Authorization', bearer(actor.accessToken))
    .send(payload);
}

describe('POST /api/reservations', () => {
  it('creates a reservation with a 7-day expiry when no copies are available', async () => {
    const { bookId } = await createBookWithCopy({ title: 'Дюна' });

    const response = await reserve(readerActor, { bookId });
    expect(response.status).toBe(201);
    const reservation = bodyAs<{ data: ReservationDto }>(response).data;

    expect(reservation).toMatchObject({
      bookId,
      readerId: readerActor.user.id,
      fulfilledLoanId: null,
      status: 'active',
      readyForPickup: false,
      book: { id: bookId, title: 'Дюна', publicationYear: null, coverUrl: null },
      reader: { id: readerActor.user.id, fullName: 'Читатель', email: 'reader@example.com' },
    });
    expect(
      Math.round(
        (new Date(reservation.expiresAt).getTime() - new Date(reservation.createdAt).getTime()) /
          DAY_MS,
      ),
    ).toBe(7);

    const dbRow = await query<{ status: string; reader_id: string }>(
      pool,
      'SELECT status, reader_id FROM reservations WHERE id = $1',
      [reservation.id],
    );
    expect(dbRow.rows[0]).toEqual({ status: 'active', reader_id: readerActor.user.id });

    const myList = await request(app)
      .get('/api/reservations/my')
      .set('Authorization', bearer(readerActor.accessToken));
    expect(myList.status).toBe(200);
    const myBody = bodyAs<ReservationListBody>(myList);
    expect(myBody.meta).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });
    expect(myBody.data[0]?.id).toBe(reservation.id);

    const adminList = await request(app)
      .get(`/api/reservations?bookId=${bookId}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(adminList.status).toBe(200);
    expect(bodyAs<ReservationListBody>(adminList).data.map((item) => item.id)).toEqual([
      reservation.id,
    ]);

    const readerAdminList = await request(app)
      .get('/api/reservations')
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(readerAdminList, 403, 'FORBIDDEN');

    const adminReserve = await reserve(adminActor, { bookId });
    expectApiError(adminReserve, 403, 'FORBIDDEN');

    const noAuthList = await request(app).get('/api/reservations');
    expectApiError(noAuthList, 401, 'UNAUTHORIZED');
    const noAuthMy = await request(app).get('/api/reservations/my');
    expectApiError(noAuthMy, 401, 'UNAUTHORIZED');
  });

  it('rejects creation with domain errors and validation failures', async () => {
    const available = await createBookWithCopy({ status: 'available' });
    const notNeeded = await reserve(readerActor, { bookId: available.bookId });
    expectApiError(notNeeded, 409, 'RESERVATION_NOT_NEEDED');

    const { bookId } = await createBookWithCopy();
    const created = await reserve(readerActor, { bookId });
    expect(created.status).toBe(201);
    const duplicate = await reserve(readerActor, { bookId });
    expectApiError(duplicate, 409, 'RESERVATION_EXISTS');

    const otherReaderReservation = await reserve(otherReaderActor, { bookId });
    expect(otherReaderReservation.status).toBe(201);

    const loanedBook = await createBookWithCopy();
    await createLoanDirect({
      copyId: loanedBook.copyId,
      readerId: readerActor.user.id,
      issuedBy: adminActor.user.id,
    });
    const alreadyLoaned = await reserve(readerActor, { bookId: loanedBook.bookId });
    expectApiError(alreadyLoaned, 409, 'BOOK_ALREADY_LOANED_BY_READER');

    const unknownBook = await reserve(readerActor, { bookId: UNKNOWN_ID });
    expectApiError(unknownBook, 404, 'NOT_FOUND');

    const badBook = await request(app)
      .post('/api/reservations')
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ bookId: 'not-a-uuid' });
    expectApiError(badBook, 400, 'VALIDATION_ERROR');

    const extraField = await request(app)
      .post('/api/reservations')
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ bookId, status: 'fulfilled' });
    expectApiError(extraField, 400, 'VALIDATION_ERROR');

    const noAuth = await request(app).post('/api/reservations').send({ bookId });
    expectApiError(noAuth, 401, 'UNAUTHORIZED');
  });

  it('lazily expires stale active reservations and allows creating a new one', async () => {
    const { bookId } = await createBookWithCopy();
    const now = Date.now();
    const stale = await createReservationDirect({
      bookId,
      readerId: readerActor.user.id,
      status: 'active',
      createdAt: new Date(now - 8 * DAY_MS),
      expiresAt: new Date(now - 1 * DAY_MS),
    });

    const created = await reserve(readerActor, { bookId });
    expect(created.status).toBe(201);

    const staleRow = await query<{ status: string }>(
      pool,
      'SELECT status FROM reservations WHERE id = $1',
      [stale.id],
    );
    expect(staleRow.rows[0]?.status).toBe('expired');

    const activeRows = await query<{ count: number }>(
      pool,
      "SELECT COUNT(*)::int AS count FROM reservations WHERE book_id = $1 AND status = 'active'",
      [bookId],
    );
    expect(activeRows.rows[0]?.count).toBe(1);

    const expiredList = await request(app)
      .get(`/api/reservations?bookId=${bookId}&status=expired`)
      .set('Authorization', bearer(adminActor.accessToken));
    const expiredBody = bodyAs<ReservationListBody>(expiredList);
    expect(expiredBody.meta.total).toBe(1);
    expect(expiredBody.data[0]).toMatchObject({ id: stale.id, status: 'expired' });

    const myExpired = await request(app)
      .get('/api/reservations/my?status=expired')
      .set('Authorization', bearer(readerActor.accessToken));
    expect(bodyAs<ReservationListBody>(myExpired).meta.total).toBe(1);

    const myActive = await request(app)
      .get('/api/reservations/my?status=active')
      .set('Authorization', bearer(readerActor.accessToken));
    const myActiveBody = bodyAs<ReservationListBody>(myActive);
    expect(myActiveBody.meta.total).toBe(1);
    expect(myActiveBody.data[0]?.id).toBe(bodyAs<{ data: ReservationDto }>(created).data.id);
  });

  it('computes readyForPickup from the presence of available copies', async () => {
    const { bookId } = await createBookWithCopy();
    const reservation = await reserve(readerActor, { bookId });
    expect(reservation.status).toBe(201);
    const reservationId = bodyAs<{ data: ReservationDto }>(reservation).data.id;

    const beforeCopy = await request(app)
      .get('/api/reservations/my')
      .set('Authorization', bearer(readerActor.accessToken));
    expect(bodyAs<ReservationListBody>(beforeCopy).data[0]?.readyForPickup).toBe(false);

    const extraCopy = await createCopy({ bookId, status: 'available' });
    const withAvailableCopy = await request(app)
      .get('/api/reservations/my')
      .set('Authorization', bearer(readerActor.accessToken));
    const availableBody = bodyAs<ReservationListBody>(withAvailableCopy);
    expect(availableBody.data.find((item) => item.id === reservationId)?.readyForPickup).toBe(true);

    await query(pool, "UPDATE book_copies SET status = 'written_off' WHERE id = $1", [
      extraCopy.id,
    ]);
    const afterWriteOff = await request(app)
      .get('/api/reservations/my')
      .set('Authorization', bearer(readerActor.accessToken));
    const afterBody = bodyAs<ReservationListBody>(afterWriteOff);
    expect(afterBody.data.find((item) => item.id === reservationId)?.readyForPickup).toBe(false);
  });
});

describe('DELETE /api/reservations/:id', () => {
  it('allows owner and admin to cancel active reservations and protects other readers and inactive rows', async () => {
    const { bookId } = await createBookWithCopy();
    const readerReservation = await reserve(readerActor, { bookId });
    expect(readerReservation.status).toBe(201);
    const readerReservationId = bodyAs<{ data: ReservationDto }>(readerReservation).data.id;

    const otherReservation = await reserve(otherReaderActor, { bookId });
    expect(otherReservation.status).toBe(201);
    const otherReservationId = bodyAs<{ data: ReservationDto }>(otherReservation).data.id;

    const otherTries = await request(app)
      .delete(`/api/reservations/${readerReservationId}`)
      .set('Authorization', bearer(otherReaderActor.accessToken));
    expectApiError(otherTries, 403, 'FORBIDDEN');

    const ownerCancel = await request(app)
      .delete(`/api/reservations/${readerReservationId}`)
      .set('Authorization', bearer(readerActor.accessToken));
    expect(ownerCancel.status).toBe(204);

    const cancelledRow = await query<{ status: string }>(
      pool,
      'SELECT status FROM reservations WHERE id = $1',
      [readerReservationId],
    );
    expect(cancelledRow.rows[0]?.status).toBe('cancelled');

    const repeatCancel = await request(app)
      .delete(`/api/reservations/${readerReservationId}`)
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(repeatCancel, 409, 'RESERVATION_NOT_ACTIVE');

    const adminCancel = await request(app)
      .delete(`/api/reservations/${otherReservationId}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(adminCancel.status).toBe(204);

    const { bookId: secondBookId } = await createBookWithCopy();
    const expiringReservation = await reserve(readerActor, { bookId: secondBookId });
    expect(expiringReservation.status).toBe(201);
    const expiringId = bodyAs<{ data: ReservationDto }>(expiringReservation).data.id;
    await query(
      pool,
      "UPDATE reservations SET created_at = now() - interval '8 days', expires_at = now() - interval '1 day' WHERE id = $1",
      [expiringId],
    );

    const cancelExpired = await request(app)
      .delete(`/api/reservations/${expiringId}`)
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(cancelExpired, 409, 'RESERVATION_NOT_ACTIVE');

    const expiredRow = await query<{ status: string }>(
      pool,
      'SELECT status FROM reservations WHERE id = $1',
      [expiringId],
    );
    expect(expiredRow.rows[0]?.status).toBe('expired');

    const unknown = await request(app)
      .delete(`/api/reservations/${UNKNOWN_ID}`)
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(unknown, 404, 'NOT_FOUND');

    const badId = await request(app)
      .delete('/api/reservations/not-a-uuid')
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(badId, 400, 'VALIDATION_ERROR');

    const noAuth = await request(app).delete(`/api/reservations/${readerReservationId}`);
    expectApiError(noAuth, 401, 'UNAUTHORIZED');
  });
});

describe('GET /api/reservations (admin queue and pagination)', () => {
  it('filters by book and status, orders queue by createdAt asc and my list by createdAt desc', async () => {
    const now = Date.now();
    const { bookId: book1 } = await createBookWithCopy({ title: 'Книга 1' });
    const { bookId: book2 } = await createBookWithCopy({ title: 'Книга 2' });

    const r1 = await createReservationDirect({
      bookId: book1,
      readerId: readerActor.user.id,
      createdAt: new Date(now - 3 * HOUR_MS),
      expiresAt: new Date(now + 6 * DAY_MS),
    });
    const r2 = await createReservationDirect({
      bookId: book1,
      readerId: otherReaderActor.user.id,
      createdAt: new Date(now - 1 * HOUR_MS),
      expiresAt: new Date(now + 7 * DAY_MS),
    });
    const r3 = await createReservationDirect({
      bookId: book2,
      readerId: readerActor.user.id,
      createdAt: new Date(now - 2 * HOUR_MS),
      expiresAt: new Date(now + 5 * DAY_MS),
    });
    const r4 = await createReservationDirect({
      bookId: book2,
      readerId: otherReaderActor.user.id,
      status: 'cancelled',
      createdAt: new Date(now - 30 * 60 * 1000),
      expiresAt: new Date(now + 4 * DAY_MS),
    });

    const queue = await request(app)
      .get(`/api/reservations?bookId=${book1}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(queue.status).toBe(200);
    const queueBody = bodyAs<ReservationListBody>(queue);
    expect(queueBody.data.map((item) => item.id)).toEqual([r1.id, r2.id]);
    expect(queueBody.meta).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 });

    const activePage = await request(app)
      .get('/api/reservations?status=active&page=1&limit=2')
      .set('Authorization', bearer(adminActor.accessToken));
    const activePageBody = bodyAs<ReservationListBody>(activePage);
    expect(activePageBody.data.map((item) => item.id)).toEqual([r1.id, r3.id]);
    expect(activePageBody.meta).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });

    const activePage2 = await request(app)
      .get('/api/reservations?status=active&page=2&limit=2')
      .set('Authorization', bearer(adminActor.accessToken));
    const activePage2Body = bodyAs<ReservationListBody>(activePage2);
    expect(activePage2Body.data.map((item) => item.id)).toEqual([r2.id]);
    expect(activePage2Body.meta).toEqual({ page: 2, limit: 2, total: 3, totalPages: 2 });

    const cancelled = await request(app)
      .get('/api/reservations?status=cancelled')
      .set('Authorization', bearer(adminActor.accessToken));
    const cancelledBody = bodyAs<ReservationListBody>(cancelled);
    expect(cancelledBody.meta.total).toBe(1);
    expect(cancelledBody.data[0]?.id).toBe(r4.id);

    const my = await request(app)
      .get('/api/reservations/my')
      .set('Authorization', bearer(readerActor.accessToken));
    const myBody = bodyAs<ReservationListBody>(my);
    expect(myBody.data.map((item) => item.id)).toEqual([r3.id, r1.id]);
    expect(myBody.meta).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 });

    const myFirst = await request(app)
      .get('/api/reservations/my?status=active&page=1&limit=1')
      .set('Authorization', bearer(readerActor.accessToken));
    const myFirstBody = bodyAs<ReservationListBody>(myFirst);
    expect(myFirstBody.data.map((item) => item.id)).toEqual([r3.id]);
    expect(myFirstBody.meta).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });

    const badQueries = [
      '/api/reservations?status=waiting',
      '/api/reservations?bookId=bad-uuid',
      '/api/reservations?limit=101',
    ];
    for (const url of badQueries) {
      const response = await request(app)
        .get(url)
        .set('Authorization', bearer(adminActor.accessToken));
      expectApiError(response, 400, 'VALIDATION_ERROR');
    }

    const badMyStatus = await request(app)
      .get('/api/reservations/my?status=waiting')
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(badMyStatus, 400, 'VALIDATION_ERROR');
  });
});

describe('GET /api/reports/summary', () => {
  it('returns zero metrics on an empty library and enforces admin access', async () => {
    const response = await request(app)
      .get('/api/reports/summary')
      .set('Authorization', bearer(adminActor.accessToken));
    expect(response.status).toBe(200);
    expect(bodyAs<{ data: ReportSummaryDto }>(response).data).toEqual({
      books: 0,
      copies: 0,
      availableCopies: 0,
      readers: 2,
      activeLoans: 0,
      overdueLoans: 0,
      activeReservations: 0,
      returnedThisMonth: 0,
    });

    const readerAttempt = await request(app)
      .get('/api/reports/summary')
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(readerAttempt, 403, 'FORBIDDEN');

    const noAuth = await request(app).get('/api/reports/summary');
    expectApiError(noAuth, 401, 'UNAUTHORIZED');
  });

  it('computes books, copies, availability, loans, overdue, reservations and returns of the current month', async () => {
    const now = Date.now();

    const book1 = await createBook({ title: 'Основная книга' });
    await createCopy({ bookId: book1.id, status: 'available' });
    await createCopy({ bookId: book1.id, status: 'available' });
    const c3 = await createCopy({ bookId: book1.id, status: 'loaned' });
    const c4 = await createCopy({ bookId: book1.id, status: 'loaned' });
    const c5 = await createCopy({ bookId: book1.id, status: 'available' });
    await createCopy({ bookId: book1.id, status: 'written_off' });
    const c7 = await createCopy({ bookId: book1.id, status: 'available' });

    const book2 = await createBook({ title: 'Вторая книга' });
    await createCopy({ bookId: book2.id, status: 'loaned' });

    await createLoanDirect({
      copyId: c3.id,
      readerId: readerActor.user.id,
      issuedBy: adminActor.user.id,
      issuedAt: new Date(now - 1 * DAY_MS),
      dueAt: new Date(now + 13 * DAY_MS),
    });
    await createLoanDirect({
      copyId: c4.id,
      readerId: otherReaderActor.user.id,
      issuedBy: adminActor.user.id,
      issuedAt: new Date(now - 20 * DAY_MS),
      dueAt: new Date(now - 6 * DAY_MS),
    });
    await createLoanDirect({
      copyId: c5.id,
      readerId: readerActor.user.id,
      issuedBy: adminActor.user.id,
      status: 'returned',
      issuedAt: new Date(now - 10 * DAY_MS),
      dueAt: new Date(now + 4 * DAY_MS),
      returnedAt: new Date(now - 1 * DAY_MS),
    });
    await createLoanDirect({
      copyId: c7.id,
      readerId: readerActor.user.id,
      issuedBy: adminActor.user.id,
      status: 'returned',
      issuedAt: new Date(now - 40 * DAY_MS),
      dueAt: new Date(now - 26 * DAY_MS),
      returnedAt: new Date(now - 35 * DAY_MS),
    });

    const activeReservation = await reserve(readerActor, { bookId: book2.id });
    expect(activeReservation.status).toBe(201);
    const staleReservation = await createReservationDirect({
      bookId: book2.id,
      readerId: otherReaderActor.user.id,
      status: 'active',
      createdAt: new Date(now - 8 * DAY_MS),
      expiresAt: new Date(now - 1 * DAY_MS),
    });
    expect(staleReservation.id).toBeTypeOf('string');

    const response = await request(app)
      .get('/api/reports/summary')
      .set('Authorization', bearer(adminActor.accessToken));
    expect(response.status).toBe(200);
    expect(bodyAs<{ data: ReportSummaryDto }>(response).data).toEqual({
      books: 2,
      copies: 8,
      availableCopies: 4,
      readers: 2,
      activeLoans: 2,
      overdueLoans: 1,
      activeReservations: 1,
      returnedThisMonth: 1,
    });

    const staleRow = await query<{ status: string }>(
      pool,
      'SELECT status FROM reservations WHERE id = $1',
      [staleReservation.id],
    );
    expect(staleRow.rows[0]?.status).toBe('expired');
  });
});
