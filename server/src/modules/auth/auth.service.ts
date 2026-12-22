import { pool, withTransaction } from '../../db/pool.js';
import { AppError } from '../../shared/AppError.js';
import { hashPassword, verifyPassword } from '../../shared/password.js';
import { generateRefreshToken, hashRefreshToken, signAccessToken } from '../../shared/tokens.js';
import type { PublicUser } from '../../shared/user.js';
import {
  findUserByEmail,
  findUserById,
  insertUser,
  mapUserRow,
} from '../users/users.repository.js';
import type { LoginInput, RegisterInput } from './auth.schemas.js';
import {
  createRefreshToken,
  findRefreshTokenByHash,
  revokeAllUserRefreshTokens,
  revokeRefreshTokenById,
  revokeRefreshTokenByHash,
} from './auth.repository.js';

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  user: PublicUser;
}

export interface RefreshResult {
  accessToken: string;
  refreshToken: string;
}

export async function registerUser(input: RegisterInput): Promise<PublicUser> {
  const passwordHash = await hashPassword(input.password);
  const row = await insertUser(pool, {
    email: input.email.trim().toLowerCase(),
    passwordHash,
    fullName: input.fullName,
    phone: input.phone ?? null,
    role: 'reader',
    isActive: true,
  });
  return mapUserRow(row);
}

export async function loginUser(input: LoginInput): Promise<LoginResult> {
  const email = input.email.trim().toLowerCase();
  const userRow = await findUserByEmail(pool, email);

  if (!userRow) {
    throw new AppError('UNAUTHORIZED', 401, 'Неверный email или пароль');
  }

  const passwordValid = await verifyPassword(userRow.password_hash, input.password);
  if (!passwordValid) {
    throw new AppError('UNAUTHORIZED', 401, 'Неверный email или пароль');
  }

  if (!userRow.is_active) {
    throw new AppError('USER_BLOCKED', 403, 'Учётная запись заблокирована');
  }

  const refresh = generateRefreshToken();
  await createRefreshToken(pool, {
    userId: userRow.id,
    tokenHash: refresh.tokenHash,
    expiresAt: refresh.expiresAt,
  });

  const accessToken = signAccessToken({ id: userRow.id, role: userRow.role });

  return {
    accessToken,
    refreshToken: refresh.token,
    user: mapUserRow(userRow),
  };
}

/**
 * Ротация refresh-токена.
 * Повторное использование уже отозванного токена отзывает все сессии пользователя.
 */
export async function refreshSession(refreshToken: string | undefined): Promise<RefreshResult> {
  if (!refreshToken) {
    throw new AppError('UNAUTHORIZED', 401, 'Требуется refresh-токен');
  }

  const tokenHash = hashRefreshToken(refreshToken);
  const tokenRow = await findRefreshTokenByHash(pool, tokenHash);

  if (!tokenRow) {
    throw new AppError('UNAUTHORIZED', 401, 'Недействительный refresh-токен');
  }

  if (tokenRow.revoked_at !== null) {
    // Повторное использование отозванного токена — компрометация: отзываем все сессии.
    await revokeAllUserRefreshTokens(pool, tokenRow.user_id);
    throw new AppError('UNAUTHORIZED', 401, 'Refresh-токен уже использован. Войдите заново');
  }

  if (new Date(tokenRow.expires_at).getTime() <= Date.now()) {
    throw new AppError('UNAUTHORIZED', 401, 'Срок действия refresh-токена истёк');
  }

  const userRow = await findUserById(pool, tokenRow.user_id);
  if (!userRow) {
    throw new AppError('UNAUTHORIZED', 401, 'Пользователь не найден');
  }

  if (!userRow.is_active) {
    await revokeAllUserRefreshTokens(pool, tokenRow.user_id);
    throw new AppError('USER_BLOCKED', 403, 'Учётная запись заблокирована');
  }

  const outcome = await withTransaction(async (client) => {
    const revoked = await revokeRefreshTokenById(client, tokenRow.id);

    if (!revoked) {
      // Токен успели использовать параллельно — трактуем как повторное использование.
      await revokeAllUserRefreshTokens(client, tokenRow.user_id);
      return { reused: true as const };
    }

    const next = generateRefreshToken();
    await createRefreshToken(client, {
      userId: tokenRow.user_id,
      tokenHash: next.tokenHash,
      expiresAt: next.expiresAt,
    });
    return { reused: false as const, next };
  });

  if (outcome.reused) {
    throw new AppError('UNAUTHORIZED', 401, 'Refresh-токен уже использован. Войдите заново');
  }

  const accessToken = signAccessToken({ id: userRow.id, role: userRow.role });

  return { accessToken, refreshToken: outcome.next.token };
}

export async function logoutSession(refreshToken: string | undefined): Promise<void> {
  if (!refreshToken) {
    return;
  }
  await revokeRefreshTokenByHash(pool, hashRefreshToken(refreshToken));
}
