import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { pool, query } from '../db/pool.js';
import type { CopyStatus, LoanDto, ReservationDto } from '../shared/dto.js';
import {
  bearer,
  bodyAs,
  createActor,
  createBook,
  createCopy,
  createLoanDirect,
  createUser,
  expectApiError,
  type Actor,
} from './helpers.js';

const app = createApp();
const DAY_MS = 24 * 60 * 60 * 1000;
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

interface LoanListBody {
  data: LoanDto[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

async function createBookWithCopy(
  options: {
    bookTitle?: string;
    inventoryNumber?: string;
    status?: CopyStatus;
  } = {},
): Promise<{ bookId: string; copyId: string; inventoryNumber: string }> {
  const book = await createBook({ title: options.bookTitle ?? 'Тестовая книга' });
  const inventoryNumber =
    options.inventoryNumber ?? `INV-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const copy = await createCopy({
    bookId: book.id,
    inventoryNumber,
    status: options.status ?? 'available',
  });
  return { bookId: book.id, copyId: copy.id, inventoryNumber };
}

function issueRequest(
  actor: Actor,
  payload: { copyId: string; readerId: string; dueAt?: string },
): request.Test {
  return request(app)
    .post('/api/loans')
    .set('Authorization', bearer(actor.accessToken))
    .send(payload);
}

describe('POST /api/loans (issue)', () => {
  it('issues an available copy with default 14-day due date and returns nested loan data', async () => {
    const { bookId, copyId } = await createBookWithCopy({
      bookTitle: 'Война и мир',
      inventoryNumber: 'INV-001',
    });

    const response = await issueRequest(adminActor, { copyId, readerId: readerActor.user.id });
    expect(response.status).toBe(201);
    const loan = bodyAs<{ data: LoanDto }>(response).data;

    expect(loan).toMatchObject({
      copyId,
      readerId: readerActor.user.id,
      issuedBy: adminActor.user.id,
      status: 'active',
      renewedCount: 0,
      isOverdue: false,
      returnedAt: null,
      notes: null,
      copy: { id: copyId, inventoryNumber: 'INV-001' },
      book: { id: bookId, title: 'Война и мир' },
      reader: { id: readerActor.user.id, fullName: 'Читатель', email: 'reader@example.com' },
    });
    const diffDays = (new Date(loan.dueAt).getTime() - new Date(loan.issuedAt).getTime()) / DAY_MS;
    expect(Math.round(diffDays)).toBe(14);

    const copyRow = await query<{ status: string }>(
      pool,
      'SELECT status FROM book_copies WHERE id = $1',
      [copyId],
    );
    expect(copyRow.rows[0]?.status).toBe('loaned');

    const byAdmin = await request(app)
      .get(`/api/loans/${loan.id}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(byAdmin.status).toBe(200);
    expect(bodyAs<{ data: LoanDto }>(byAdmin).data.id).toBe(loan.id);

    const byOwner = await request(app)
      .get(`/api/loans/${loan.id}`)
      .set('Authorization', bearer(readerActor.accessToken));
    expect(byOwner.status).toBe(200);

    const byOther = await request(app)
      .get(`/api/loans/${loan.id}`)
      .set('Authorization', bearer(otherReaderActor.accessToken));
    expectApiError(byOther, 403, 'FORBIDDEN');

    const badId = await request(app)
      .get('/api/loans/not-a-uuid')
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(badId, 400, 'VALIDATION_ERROR');

    const unknown = await request(app)
      .get(`/api/loans/${UNKNOWN_ID}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(unknown, 404, 'NOT_FOUND');

    const noAuth = await request(app).get(`/api/loans/${loan.id}`);
    expectApiError(noAuth, 401, 'UNAUTHORIZED');
  });

  it('accepts a custom due date and returns domain errors for unavailable copy or invalid due date', async () => {
    const first = await createBookWithCopy({ inventoryNumber: 'INV-CUSTOM' });
    const customDueAt = new Date(Date.now() + 5 * DAY_MS).toISOString();

    const custom = await issueRequest(adminActor, {
      copyId: first.copyId,
      readerId: readerActor.user.id,
      dueAt: customDueAt,
    });
    expect(custom.status).toBe(201);
    expect(bodyAs<{ data: LoanDto }>(custom).data.dueAt).toBe(customDueAt);

    const secondIssue = await issueRequest(adminActor, {
      copyId: first.copyId,
      readerId: otherReaderActor.user.id,
    });
    expectApiError(secondIssue, 409, 'COPY_NOT_AVAILABLE');

    const writtenOff = await createBookWithCopy({ status: 'written_off' });
    const issueWrittenOff = await issueRequest(adminActor, {
      copyId: writtenOff.copyId,
      readerId: readerActor.user.id,
    });
    expectApiError(issueWrittenOff, 409, 'COPY_NOT_AVAILABLE');

    const availableCopy = await createBookWithCopy();
    const unknownCopy = await issueRequest(adminActor, {
      copyId: UNKNOWN_ID,
      readerId: readerActor.user.id,
    });
    expectApiError(unknownCopy, 404, 'NOT_FOUND');

    const unknownReader = await issueRequest(adminActor, {
      copyId: availableCopy.copyId,
      readerId: UNKNOWN_ID,
    });
    expectApiError(unknownReader, 404, 'NOT_FOUND');

    const targetsAdmin = await issueRequest(adminActor, {
      copyId: availableCopy.copyId,
      readerId: adminActor.user.id,
    });
    expectApiError(targetsAdmin, 400, 'INVALID_REFERENCE');

    const blockedReader = await createUser({
      role: 'reader',
      isActive: false,
      email: 'blocked@example.com',
    });
    const issueBlocked = await issueRequest(adminActor, {
      copyId: availableCopy.copyId,
      readerId: blockedReader.id,
    });
    expectApiError(issueBlocked, 409, 'READER_BLOCKED');

    const pastDue = await issueRequest(adminActor, {
      copyId: availableCopy.copyId,
      readerId: readerActor.user.id,
      dueAt: new Date(Date.now() - DAY_MS).toISOString(),
    });
    expectApiError(pastDue, 400, 'INVALID_DUE_DATE');

    const tooFarDue = await issueRequest(adminActor, {
      copyId: availableCopy.copyId,
      readerId: readerActor.user.id,
      dueAt: new Date(Date.now() + 61 * DAY_MS).toISOString(),
    });
    expectApiError(tooFarDue, 400, 'INVALID_DUE_DATE');

    const malformedDue = await issueRequest(adminActor, {
      copyId: availableCopy.copyId,
      readerId: readerActor.user.id,
      dueAt: 'not-a-date',
    });
    expectApiError(malformedDue, 400, 'VALIDATION_ERROR');

    const invalidId = await issueRequest(adminActor, {
      copyId: 'not-a-uuid',
      readerId: readerActor.user.id,
    });
    expectApiError(invalidId, 400, 'VALIDATION_ERROR');

    const readerAttempt = await issueRequest(readerActor, {
      copyId: availableCopy.copyId,
      readerId: otherReaderActor.user.id,
    });
    expectApiError(readerAttempt, 403, 'FORBIDDEN');

    const noAuth = await request(app)
      .post('/api/loans')
      .send({ copyId: availableCopy.copyId, readerId: readerActor.user.id });
    expectApiError(noAuth, 401, 'UNAUTHORIZED');
  });

  it('enforces the limit of 5 active loans per reader', async () => {
    const book = await createBook({ title: 'Многотомник' });
    const copies = [];
    for (let index = 0; index < 6; index += 1) {
      copies.push(
        await createCopy({
          bookId: book.id,
          inventoryNumber: `INV-LIMIT-${index}`,
          status: index < 5 ? 'loaned' : 'available',
        }),
      );
    }

    for (const copy of copies.slice(0, 5)) {
      await createLoanDirect({
        copyId: copy.id,
        readerId: readerActor.user.id,
        issuedBy: adminActor.user.id,
      });
    }

    const sixthCopy = copies[5];
    if (!sixthCopy) {
      throw new Error('Не создан шестой экземпляр');
    }

    const response = await issueRequest(adminActor, {
      copyId: sixthCopy.id,
      readerId: readerActor.user.id,
    });
    expectApiError(response, 409, 'LOAN_LIMIT_REACHED');

    const activeCount = await query<{ count: number }>(
      pool,
      "SELECT COUNT(*)::int AS count FROM loans WHERE reader_id = $1 AND status = 'active'",
      [readerActor.user.id],
    );
    expect(activeCount.rows[0]?.count).toBe(5);

    const copyStatus = await query<{ status: string }>(
      pool,
      'SELECT status FROM book_copies WHERE id = $1',
      [sixthCopy.id],
    );
    expect(copyStatus.rows[0]?.status).toBe('available');
  });

  it('fulfills the reader active reservation for the book inside the issue transaction', async () => {
    const { bookId, copyId } = await createBookWithCopy({ status: 'loaned' });
    const otherLoan = await createLoanDirect({
      copyId,
      readerId: otherReaderActor.user.id,
      issuedBy: adminActor.user.id,
    });

    const reservationResponse = await request(app)
      .post('/api/reservations')
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ bookId });
    expect(reservationResponse.status).toBe(201);
    const reservation = bodyAs<{ data: ReservationDto }>(reservationResponse).data;

    const returnOther = await request(app)
      .post(`/api/loans/${otherLoan.id}/return`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(returnOther.status).toBe(200);

    const issue = await issueRequest(adminActor, { copyId, readerId: readerActor.user.id });
    expect(issue.status).toBe(201);
    const loan = bodyAs<{ data: LoanDto }>(issue).data;

    const myReservations = await request(app)
      .get('/api/reservations/my')
      .set('Authorization', bearer(readerActor.accessToken));
    expect(myReservations.status).toBe(200);
    const reservations = bodyAs<{ data: ReservationDto[] }>(myReservations).data;
    const fulfilled = reservations.find((item) => item.id === reservation.id);
    expect(fulfilled).toMatchObject({
      status: 'fulfilled',
      fulfilledLoanId: loan.id,
      readyForPickup: false,
    });
  });
});

describe('GET /api/loans and /api/loans/my', () => {
  async function seedLoans(): Promise<{
    loanActive: string;
    loanOverdue: string;
    loanReturned: string;
    warBookId: string;
  }> {
    const now = Date.now();
    const warBook = await createBook({ title: 'Война и мир' });
    const masterBook = await createBook({ title: 'Мастер и Маргарита' });
    const crimeBook = await createBook({ title: 'Преступление и наказание' });

    const copy1 = await createCopy({
      bookId: warBook.id,
      inventoryNumber: 'INV-001',
      status: 'loaned',
    });
    const copy2 = await createCopy({
      bookId: masterBook.id,
      inventoryNumber: 'INV-002',
      status: 'loaned',
    });
    const copy3 = await createCopy({
      bookId: crimeBook.id,
      inventoryNumber: 'INV-003',
      status: 'available',
    });

    const loan1 = await createLoanDirect({
      copyId: copy1.id,
      readerId: readerActor.user.id,
      issuedBy: adminActor.user.id,
      issuedAt: new Date(now - 1 * DAY_MS),
      dueAt: new Date(now + 13 * DAY_MS),
    });
    const loan2 = await createLoanDirect({
      copyId: copy2.id,
      readerId: readerActor.user.id,
      issuedBy: adminActor.user.id,
      issuedAt: new Date(now - 20 * DAY_MS),
      dueAt: new Date(now - 6 * DAY_MS),
    });
    const loan3 = await createLoanDirect({
      copyId: copy3.id,
      readerId: otherReaderActor.user.id,
      issuedBy: adminActor.user.id,
      status: 'returned',
      issuedAt: new Date(now - 10 * DAY_MS),
      dueAt: new Date(now + 4 * DAY_MS),
      returnedAt: new Date(now - 1 * DAY_MS),
    });

    return {
      loanActive: loan1.id,
      loanOverdue: loan2.id,
      loanReturned: loan3.id,
      warBookId: warBook.id,
    };
  }

  it('filters, searches, sorts and paginates loans for admin', async () => {
    const { loanActive, loanOverdue, loanReturned, warBookId } = await seedLoans();

    const all = await request(app)
      .get('/api/loans?sort=dueAt&order=asc')
      .set('Authorization', bearer(adminActor.accessToken));
    expect(all.status).toBe(200);
    const allBody = bodyAs<LoanListBody>(all);
    expect(allBody.meta).toEqual({ page: 1, limit: 20, total: 3, totalPages: 1 });
    expect(allBody.data.map((loan) => loan.id)).toEqual([loanOverdue, loanReturned, loanActive]);
    expect(allBody.data.map((loan) => loan.isOverdue)).toEqual([true, false, false]);

    const active = await request(app)
      .get('/api/loans?status=active')
      .set('Authorization', bearer(adminActor.accessToken));
    expect(
      bodyAs<LoanListBody>(active)
        .data.map((loan) => loan.id)
        .sort(),
    ).toEqual([loanActive, loanOverdue].sort());

    const overdue = await request(app)
      .get('/api/loans?status=overdue')
      .set('Authorization', bearer(adminActor.accessToken));
    const overdueBody = bodyAs<LoanListBody>(overdue);
    expect(overdueBody.meta.total).toBe(1);
    expect(overdueBody.data[0]).toMatchObject({ id: loanOverdue, isOverdue: true });

    const returned = await request(app)
      .get('/api/loans?status=returned')
      .set('Authorization', bearer(adminActor.accessToken));
    const returnedBody = bodyAs<LoanListBody>(returned);
    expect(returnedBody.meta.total).toBe(1);
    expect(returnedBody.data[0]).toMatchObject({ id: loanReturned, isOverdue: false });
    expect(returnedBody.data[0]?.returnedAt).toBeTypeOf('string');

    const byReader = await request(app)
      .get(`/api/loans?readerId=${readerActor.user.id}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(bodyAs<LoanListBody>(byReader).meta.total).toBe(2);

    const byBook = await request(app)
      .get(`/api/loans?bookId=${warBookId}`)
      .set('Authorization', bearer(adminActor.accessToken));
    const byBookBody = bodyAs<LoanListBody>(byBook);
    expect(byBookBody.meta.total).toBe(1);
    expect(byBookBody.data[0]?.id).toBe(loanActive);

    const searchCases: Array<[string, string]> = [
      ['мастер', loanOverdue],
      ['INV-003', loanReturned],
      ['other@example.com', loanReturned],
      ['Другой', loanReturned],
    ];
    for (const [query, expectedId] of searchCases) {
      const response = await request(app)
        .get(`/api/loans?q=${encodeURIComponent(query)}`)
        .set('Authorization', bearer(adminActor.accessToken));
      expect(response.status).toBe(200);
      const body = bodyAs<LoanListBody>(response);
      expect(body.meta.total).toBe(1);
      expect(body.data[0]?.id).toBe(expectedId);
    }

    const page2 = await request(app)
      .get('/api/loans?page=2&limit=1&sort=dueAt&order=asc')
      .set('Authorization', bearer(adminActor.accessToken));
    const page2Body = bodyAs<LoanListBody>(page2);
    expect(page2Body.data.map((loan) => loan.id)).toEqual([loanReturned]);
    expect(page2Body.meta).toEqual({ page: 2, limit: 1, total: 3, totalPages: 3 });

    const badQueries = [
      '/api/loans?status=lost',
      '/api/loans?limit=101',
      '/api/loans?readerId=bad-uuid',
      '/api/loans?bookId=bad-uuid',
      '/api/loans?sort=unknown',
    ];
    for (const url of badQueries) {
      const response = await request(app)
        .get(url)
        .set('Authorization', bearer(adminActor.accessToken));
      expectApiError(response, 400, 'VALIDATION_ERROR');
    }

    const readerList = await request(app)
      .get('/api/loans')
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(readerList, 403, 'FORBIDDEN');

    const noAuth = await request(app).get('/api/loans');
    expectApiError(noAuth, 401, 'UNAUTHORIZED');
  });

  it('returns only own loans for /api/loans/my with status filter', async () => {
    const { loanActive, loanOverdue, loanReturned } = await seedLoans();

    const readerActive = await request(app)
      .get('/api/loans/my?status=active')
      .set('Authorization', bearer(readerActor.accessToken));
    expect(readerActive.status).toBe(200);
    const readerActiveBody = bodyAs<LoanListBody>(readerActive);
    expect(readerActiveBody.data.map((loan) => loan.id).sort()).toEqual(
      [loanActive, loanOverdue].sort(),
    );

    const readerOverdue = await request(app)
      .get('/api/loans/my?status=overdue')
      .set('Authorization', bearer(readerActor.accessToken));
    const readerOverdueBody = bodyAs<LoanListBody>(readerOverdue);
    expect(readerOverdueBody.meta.total).toBe(1);
    expect(readerOverdueBody.data[0]?.id).toBe(loanOverdue);

    const readerReturned = await request(app)
      .get('/api/loans/my?status=returned')
      .set('Authorization', bearer(readerActor.accessToken));
    expect(bodyAs<LoanListBody>(readerReturned).meta.total).toBe(0);

    const otherLoans = await request(app)
      .get('/api/loans/my')
      .set('Authorization', bearer(otherReaderActor.accessToken));
    const otherLoansBody = bodyAs<LoanListBody>(otherLoans);
    expect(otherLoansBody.meta.total).toBe(1);
    expect(otherLoansBody.data[0]?.id).toBe(loanReturned);

    const badStatus = await request(app)
      .get('/api/loans/my?status=lost')
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(badStatus, 400, 'VALIDATION_ERROR');

    const noAuth = await request(app).get('/api/loans/my');
    expectApiError(noAuth, 401, 'UNAUTHORIZED');
  });
});

describe('POST /api/loans/:id/return', () => {
  it('returns an active loan, frees the copy and rejects a repeated return', async () => {
    const { copyId } = await createBookWithCopy();
    const issue = await issueRequest(adminActor, { copyId, readerId: readerActor.user.id });
    expect(issue.status).toBe(201);
    const loan = bodyAs<{ data: LoanDto }>(issue).data;

    const returned = await request(app)
      .post(`/api/loans/${loan.id}/return`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(returned.status).toBe(200);
    const returnedLoan = bodyAs<{ data: LoanDto }>(returned).data;
    expect(returnedLoan).toMatchObject({ status: 'returned', isOverdue: false });
    expect(returnedLoan.returnedAt).toBeTypeOf('string');

    const copyRow = await query<{ status: string }>(
      pool,
      'SELECT status FROM book_copies WHERE id = $1',
      [copyId],
    );
    expect(copyRow.rows[0]?.status).toBe('available');

    const repeated = await request(app)
      .post(`/api/loans/${loan.id}/return`)
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(repeated, 409, 'LOAN_ALREADY_RETURNED');

    const readerAttempt = await request(app)
      .post(`/api/loans/${loan.id}/return`)
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(readerAttempt, 403, 'FORBIDDEN');

    const unknown = await request(app)
      .post(`/api/loans/${UNKNOWN_ID}/return`)
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(unknown, 404, 'NOT_FOUND');

    const badId = await request(app)
      .post('/api/loans/not-a-uuid/return')
      .set('Authorization', bearer(adminActor.accessToken));
    expectApiError(badId, 400, 'VALIDATION_ERROR');

    const noAuth = await request(app).post(`/api/loans/${loan.id}/return`);
    expectApiError(noAuth, 401, 'UNAUTHORIZED');
  });

  it('returns an overdue loan with returnedAt later than dueAt and clears isOverdue', async () => {
    const { copyId } = await createBookWithCopy({ status: 'loaned' });
    const now = Date.now();
    const overdueLoan = await createLoanDirect({
      copyId,
      readerId: readerActor.user.id,
      issuedBy: adminActor.user.id,
      issuedAt: new Date(now - 20 * DAY_MS),
      dueAt: new Date(now - 6 * DAY_MS),
    });

    const returned = await request(app)
      .post(`/api/loans/${overdueLoan.id}/return`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(returned.status).toBe(200);
    const returnedLoan = bodyAs<{ data: LoanDto }>(returned).data;
    expect(returnedLoan.status).toBe('returned');
    expect(returnedLoan.isOverdue).toBe(false);
    expect(new Date(returnedLoan.returnedAt ?? 0).getTime()).toBeGreaterThan(
      new Date(returnedLoan.dueAt).getTime(),
    );

    const copyRow = await query<{ status: string }>(
      pool,
      'SELECT status FROM book_copies WHERE id = $1',
      [copyId],
    );
    expect(copyRow.rows[0]?.status).toBe('available');
  });
});

describe('POST /api/loans/:id/renew', () => {
  it('extends a loan by 14 days for the owner and allows renewal only once', async () => {
    const { copyId } = await createBookWithCopy();
    const issue = await issueRequest(adminActor, { copyId, readerId: readerActor.user.id });
    const loan = bodyAs<{ data: LoanDto }>(issue).data;
    const originalDue = new Date(loan.dueAt).getTime();

    const renewed = await request(app)
      .post(`/api/loans/${loan.id}/renew`)
      .set('Authorization', bearer(readerActor.accessToken));
    expect(renewed.status).toBe(200);
    const renewedLoan = bodyAs<{ data: LoanDto }>(renewed).data;
    expect(renewedLoan.renewedCount).toBe(1);
    expect(new Date(renewedLoan.dueAt).getTime() - originalDue).toBe(14 * DAY_MS);

    const repeated = await request(app)
      .post(`/api/loans/${loan.id}/renew`)
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(repeated, 409, 'RENEW_LIMIT_REACHED');

    const renewedCount = await query<{ renewed_count: number }>(
      pool,
      'SELECT renewed_count FROM loans WHERE id = $1',
      [loan.id],
    );
    expect(renewedCount.rows[0]?.renewed_count).toBe(1);
  });

  it('allows admin to renew, forbids other readers and returns 404/400/401', async () => {
    const { copyId } = await createBookWithCopy();
    const issue = await issueRequest(adminActor, { copyId, readerId: readerActor.user.id });
    const loan = bodyAs<{ data: LoanDto }>(issue).data;

    const otherReader = await request(app)
      .post(`/api/loans/${loan.id}/renew`)
      .set('Authorization', bearer(otherReaderActor.accessToken));
    expectApiError(otherReader, 403, 'FORBIDDEN');

    const byAdmin = await request(app)
      .post(`/api/loans/${loan.id}/renew`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(byAdmin.status).toBe(200);
    expect(bodyAs<{ data: LoanDto }>(byAdmin).data.renewedCount).toBe(1);

    const unknown = await request(app)
      .post(`/api/loans/${UNKNOWN_ID}/renew`)
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(unknown, 404, 'NOT_FOUND');

    const badId = await request(app)
      .post('/api/loans/not-a-uuid/renew')
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(badId, 400, 'VALIDATION_ERROR');

    const noAuth = await request(app).post(`/api/loans/${loan.id}/renew`);
    expectApiError(noAuth, 401, 'UNAUTHORIZED');
  });

  it('rejects renewal of an overdue loan', async () => {
    const { copyId } = await createBookWithCopy({ status: 'loaned' });
    const now = Date.now();
    const overdue = await createLoanDirect({
      copyId,
      readerId: readerActor.user.id,
      issuedBy: adminActor.user.id,
      issuedAt: new Date(now - 20 * DAY_MS),
      dueAt: new Date(now - 6 * DAY_MS),
    });

    const response = await request(app)
      .post(`/api/loans/${overdue.id}/renew`)
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(response, 409, 'LOAN_OVERDUE');
  });

  it('rejects renewal when another reader has an active reservation for the book', async () => {
    const { bookId, copyId } = await createBookWithCopy();
    const issue = await issueRequest(adminActor, { copyId, readerId: readerActor.user.id });
    const loan = bodyAs<{ data: LoanDto }>(issue).data;

    const reservation = await request(app)
      .post('/api/reservations')
      .set('Authorization', bearer(otherReaderActor.accessToken))
      .send({ bookId });
    expect(reservation.status).toBe(201);

    const renew = await request(app)
      .post(`/api/loans/${loan.id}/renew`)
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(renew, 409, 'BOOK_RESERVED_BY_OTHER');
  });

  it('rejects renewal of an already returned loan', async () => {
    const { copyId } = await createBookWithCopy();
    const issue = await issueRequest(adminActor, { copyId, readerId: readerActor.user.id });
    const loan = bodyAs<{ data: LoanDto }>(issue).data;

    const returned = await request(app)
      .post(`/api/loans/${loan.id}/return`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(returned.status).toBe(200);

    const renew = await request(app)
      .post(`/api/loans/${loan.id}/renew`)
      .set('Authorization', bearer(readerActor.accessToken));
    expectApiError(renew, 409, 'LOAN_ALREADY_RETURNED');
  });
});

describe('concurrent issue of a single copy', () => {
  it('allows exactly one of two parallel issue requests and returns 409 COPY_NOT_AVAILABLE for the other', async () => {
    const { copyId } = await createBookWithCopy();

    const [first, second] = await Promise.all([
      issueRequest(adminActor, { copyId, readerId: readerActor.user.id }),
      issueRequest(adminActor, { copyId, readerId: otherReaderActor.user.id }),
    ]);

    const statuses = [first.status, second.status].sort((left, right) => left - right);
    expect(statuses).toEqual([201, 409]);

    const failed = first.status === 409 ? first : second;
    expectApiError(failed, 409, 'COPY_NOT_AVAILABLE');

    const activeLoans = await query<{ count: number }>(
      pool,
      "SELECT COUNT(*)::int AS count FROM loans WHERE copy_id = $1 AND status = 'active'",
      [copyId],
    );
    expect(activeLoans.rows[0]?.count).toBe(1);

    const copyRow = await query<{ status: string }>(
      pool,
      'SELECT status FROM book_copies WHERE id = $1',
      [copyId],
    );
    expect(copyRow.rows[0]?.status).toBe('loaned');
  });
});
