import { pool, withTransaction } from '../../db/pool.js';
import { AppError } from '../../shared/AppError.js';
import type { LoanDto, ReservationDto } from '../../shared/dto.js';
import { buildPageMeta, type PageMeta } from '../../shared/pagination.js';
import { hashPassword, verifyPassword } from '../../shared/password.js';
import { hashRefreshToken } from '../../shared/tokens.js';
import type { PublicUser } from '../../shared/user.js';
import { revokeAllUserRefreshTokens } from '../auth/auth.repository.js';
import { listActiveLoansByReader } from '../loans/loans.repository.js';
import { listActiveReservationsByReader } from '../reservations/reservations.repository.js';
import type {
  ChangePasswordInput,
  CreateUserInput,
  ListUsersQuery,
  UpdateMeInput,
  UpdateUserInput,
} from './users.schemas.js';
import * as usersRepository from './users.repository.js';

export interface UserDetails extends PublicUser {
  activeLoansCount: number;
  overdueLoansCount: number;
  activeReservationsCount: number;
  activeLoans: LoanDto[];
  activeReservations: ReservationDto[];
}

export interface UserListResult {
  data: PublicUser[];
  meta: PageMeta;
}

export async function createUser(input: CreateUserInput): Promise<PublicUser> {
  const passwordHash = await hashPassword(input.password);
  const row = await usersRepository.insertUser(pool, {
    email: input.email.trim().toLowerCase(),
    passwordHash,
    fullName: input.fullName,
    phone: input.phone ?? null,
    role: input.role,
    isActive: true,
  });
  return usersRepository.mapUserRow(row);
}

export async function listUsers(filters: ListUsersQuery): Promise<UserListResult> {
  const [rows, total] = await Promise.all([
    usersRepository.listUsers(pool, filters),
    usersRepository.countUsers(pool, filters),
  ]);

  return {
    data: rows.map(usersRepository.mapUserRow),
    meta: buildPageMeta(total, filters.page, filters.limit),
  };
}

export async function getUserDetails(id: string): Promise<UserDetails> {
  const row = await usersRepository.findUserById(pool, id);
  if (!row) {
    throw new AppError('NOT_FOUND', 404, 'Пользователь не найден');
  }

  const [activeLoans, activeReservations] = await Promise.all([
    listActiveLoansByReader(pool, id),
    listActiveReservationsByReader(pool, id),
  ]);

  return {
    ...usersRepository.mapUserRow(row),
    activeLoansCount: activeLoans.length,
    overdueLoansCount: activeLoans.filter((loan) => loan.isOverdue).length,
    activeReservationsCount: activeReservations.length,
    activeLoans,
    activeReservations,
  };
}

export async function updateCurrentUser(userId: string, input: UpdateMeInput): Promise<PublicUser> {
  const updated = await usersRepository.updateUserProfile(pool, userId, {
    fullName: input.fullName,
    phone: input.phone,
  });

  if (!updated) {
    throw new AppError('NOT_FOUND', 404, 'Пользователь не найден');
  }

  return usersRepository.mapUserRow(updated);
}

export async function changePassword(
  user: PublicUser,
  input: ChangePasswordInput,
  currentRefreshToken: string | undefined,
): Promise<void> {
  const row = await usersRepository.findUserById(pool, user.id);
  if (!row) {
    throw new AppError('UNAUTHORIZED', 401, 'Пользователь не найден');
  }

  const currentValid = await verifyPassword(row.password_hash, input.currentPassword);
  if (!currentValid) {
    throw new AppError('INVALID_CURRENT_PASSWORD', 400, 'Неверный текущий пароль');
  }

  const newHash = await hashPassword(input.newPassword);
  const exceptTokenHash =
    currentRefreshToken !== undefined ? hashRefreshToken(currentRefreshToken) : undefined;

  await withTransaction(async (client) => {
    await usersRepository.updatePasswordHash(client, user.id, newHash);
    await revokeAllUserRefreshTokens(client, user.id, exceptTokenHash);
  });
}

export async function updateUser(
  actor: PublicUser,
  targetId: string,
  input: UpdateUserInput,
): Promise<PublicUser> {
  return withTransaction(async (client) => {
    const target = await usersRepository.findUserById(client, targetId);
    if (!target) {
      throw new AppError('NOT_FOUND', 404, 'Пользователь не найден');
    }

    const nextRole = input.role ?? target.role;
    const nextActive = input.isActive ?? target.is_active;
    const targetIsActiveAdmin = target.role === 'admin' && target.is_active;
    const targetRemainsActiveAdmin = nextRole === 'admin' && nextActive;

    if (targetIsActiveAdmin && !targetRemainsActiveAdmin) {
      // Блокируем активных администраторов, чтобы параллельные запросы не сняли роль у всех сразу.
      const activeAdminIds = await usersRepository.lockActiveAdminIds(client);
      const otherActiveAdmins = activeAdminIds.filter((id) => id !== target.id).length;
      if (otherActiveAdmins === 0) {
        throw new AppError(
          'LAST_ADMIN',
          409,
          'Нельзя заблокировать или понизить последнего активного администратора',
        );
      }
    }

    const selfBlocks = target.id === actor.id && nextActive === false && target.is_active;
    const selfDemotes = target.id === actor.id && target.role === 'admin' && nextRole !== 'admin';

    if (selfBlocks || selfDemotes) {
      throw new AppError(
        'CANNOT_BLOCK_SELF',
        409,
        'Нельзя заблокировать или понизить собственную учётную запись',
      );
    }

    const updated = await usersRepository.updateUserAdmin(client, target.id, {
      fullName: input.fullName,
      phone: input.phone,
      role: input.role,
      isActive: input.isActive,
    });

    if (!updated) {
      throw new AppError('NOT_FOUND', 404, 'Пользователь не найден');
    }

    if (target.is_active && nextActive === false) {
      await revokeAllUserRefreshTokens(client, target.id);
    }

    return usersRepository.mapUserRow(updated);
  });
}
