import { pool, withTransaction } from '../../db/pool.js';
import { AppError } from '../../shared/AppError.js';
import type { LoanDto } from '../../shared/dto.js';
import { buildPageMeta, type PageMeta } from '../../shared/pagination.js';
import type { PublicUser } from '../../shared/user.js';
import * as copiesRepository from '../copies/copies.repository.js';
import * as reservationsRepository from '../reservations/reservations.repository.js';
import * as usersRepository from '../users/users.repository.js';
import type { IssueLoanInput, ListLoansQuery, ListMyLoansQuery } from './loans.schemas.js';
import * as loansRepository from './loans.repository.js';

export interface LoanListResult {
  data: LoanDto[];
  meta: PageMeta;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_LOAN_DAYS = 14;
const MAX_LOAN_DAYS = 60;
const RENEW_DAYS = 14;
const MAX_ACTIVE_LOANS = 5;

export async function listLoans(query: ListLoansQuery): Promise<LoanListResult> {
  const [rows, total] = await Promise.all([
    loansRepository.listLoans(pool, query),
    loansRepository.countLoans(pool, query),
  ]);
  return {
    data: rows.map(loansRepository.mapLoanRow),
    meta: buildPageMeta(total, query.page, query.limit),
  };
}

export async function listMyLoans(
  user: PublicUser,
  query: ListMyLoansQuery,
): Promise<LoanListResult> {
  const filters = {
    readerId: user.id,
    status: query.status,
    sort: 'issuedAt' as const,
    order: 'desc' as const,
    page: query.page,
    limit: query.limit,
  };
  const [rows, total] = await Promise.all([
    loansRepository.listLoans(pool, filters),
    loansRepository.countLoans(pool, filters),
  ]);
  return {
    data: rows.map(loansRepository.mapLoanRow),
    meta: buildPageMeta(total, query.page, query.limit),
  };
}

export async function getLoanById(id: string, actor: PublicUser): Promise<LoanDto> {
  const row = await loansRepository.findLoanById(pool, id);
  if (!row) {
    throw new AppError('NOT_FOUND', 404, 'Выдача не найдена');
  }

  if (actor.role !== 'admin' && row.reader_id !== actor.id) {
    throw new AppError('FORBIDDEN', 403, 'Нельзя просматривать чужую выдачу');
  }

  return loansRepository.mapLoanRow(row);
}

function resolveDueAt(rawDueAt: string | undefined, now: Date): Date {
  if (rawDueAt === undefined) {
    return new Date(now.getTime() + DEFAULT_LOAN_DAYS * DAY_MS);
  }

  const dueAt = new Date(rawDueAt);
  if (
    Number.isNaN(dueAt.getTime()) ||
    dueAt.getTime() <= now.getTime() ||
    dueAt.getTime() > now.getTime() + MAX_LOAN_DAYS * DAY_MS
  ) {
    throw new AppError(
      'INVALID_DUE_DATE',
      400,
      'Срок возврата должен быть в будущем и не позднее 60 дней от текущего момента',
    );
  }

  return dueAt;
}

export async function issueLoan(actor: PublicUser, input: IssueLoanInput): Promise<LoanDto> {
  const now = new Date();
  const dueAt = resolveDueAt(input.dueAt, now);

  return withTransaction(async (client) => {
    await reservationsRepository.expireOverdueReservations(client);

    const copy = await copiesRepository.findCopyByIdForUpdate(client, input.copyId);
    if (!copy) {
      throw new AppError('NOT_FOUND', 404, 'Экземпляр не найден');
    }
    if (copy.status !== 'available') {
      throw new AppError('COPY_NOT_AVAILABLE', 409, 'Экземпляр недоступен для выдачи');
    }

    const reader = await usersRepository.findUserById(client, input.readerId);
    if (!reader) {
      throw new AppError('NOT_FOUND', 404, 'Читатель не найден');
    }
    if (reader.role !== 'reader') {
      throw new AppError('INVALID_REFERENCE', 400, 'Пользователь не является читателем');
    }
    if (!reader.is_active) {
      throw new AppError('READER_BLOCKED', 409, 'Читатель заблокирован');
    }

    const activeLoans = await loansRepository.countActiveLoansByReader(client, reader.id);
    if (activeLoans >= MAX_ACTIVE_LOANS) {
      throw new AppError(
        'LOAN_LIMIT_REACHED',
        409,
        `Достигнут лимит активных выдач (${MAX_ACTIVE_LOANS})`,
      );
    }

    const loanId = await loansRepository.insertLoan(client, {
      copyId: copy.id,
      readerId: reader.id,
      issuedBy: actor.id,
      issuedAt: now,
      dueAt,
    });

    await copiesRepository.updateCopyRow(client, copy.id, { status: 'loaned' });

    const reservationId =
      await reservationsRepository.findActiveReservationIdForReaderBookForUpdate(
        client,
        copy.book_id,
        reader.id,
      );
    if (reservationId) {
      await reservationsRepository.markReservationFulfilled(client, reservationId, loanId);
    }

    const row = await loansRepository.findLoanById(client, loanId);
    if (!row) {
      throw new Error('Не удалось получить созданную выдачу');
    }
    return loansRepository.mapLoanRow(row);
  });
}

export async function returnLoan(loanId: string): Promise<LoanDto> {
  return withTransaction(async (client) => {
    const loan = await loansRepository.findLoanRowForUpdate(client, loanId);
    if (!loan) {
      throw new AppError('NOT_FOUND', 404, 'Выдача не найдена');
    }
    if (loan.status !== 'active') {
      throw new AppError('LOAN_ALREADY_RETURNED', 409, 'Выдача уже возвращена');
    }

    await loansRepository.markLoanReturned(client, loanId);
    await copiesRepository.updateCopyRow(client, loan.copy_id, { status: 'available' });

    const row = await loansRepository.findLoanById(client, loanId);
    if (!row) {
      throw new Error('Не удалось получить возвращённую выдачу');
    }
    return loansRepository.mapLoanRow(row);
  });
}

export async function renewLoan(actor: PublicUser, loanId: string): Promise<LoanDto> {
  return withTransaction(async (client) => {
    const loan = await loansRepository.findLoanRowForUpdate(client, loanId);
    if (!loan) {
      throw new AppError('NOT_FOUND', 404, 'Выдача не найдена');
    }

    if (actor.role !== 'admin' && loan.reader_id !== actor.id) {
      throw new AppError('FORBIDDEN', 403, 'Нельзя продлить чужую выдачу');
    }

    if (loan.status !== 'active') {
      throw new AppError('LOAN_ALREADY_RETURNED', 409, 'Выдача уже возвращена');
    }

    if (new Date(loan.due_at).getTime() < Date.now()) {
      throw new AppError('LOAN_OVERDUE', 409, 'Нельзя продлить просроченную выдачу');
    }

    if (loan.renewed_count >= 1) {
      throw new AppError('RENEW_LIMIT_REACHED', 409, 'Выдачу можно продлить только один раз');
    }

    await reservationsRepository.expireOverdueReservations(client);

    const copy = await copiesRepository.findCopyById(client, loan.copy_id);
    if (copy) {
      const reservedByOther = await reservationsRepository.hasActiveReservationByOtherReader(
        client,
        copy.book_id,
        loan.reader_id,
      );
      if (reservedByOther) {
        throw new AppError('BOOK_RESERVED_BY_OTHER', 409, 'Книга забронирована другим читателем');
      }
    }

    const newDueAt = new Date(new Date(loan.due_at).getTime() + RENEW_DAYS * DAY_MS);
    await loansRepository.renewLoanRow(client, loan.id, newDueAt);

    const row = await loansRepository.findLoanById(client, loan.id);
    if (!row) {
      throw new Error('Не удалось получить продлённую выдачу');
    }
    return loansRepository.mapLoanRow(row);
  });
}
