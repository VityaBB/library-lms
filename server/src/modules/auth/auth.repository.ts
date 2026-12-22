import { query, type Db } from '../../db/pool.js';

export type RefreshTokenRow = {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: Date;
  revoked_at: Date | null;
  created_at: Date;
};

export interface CreateRefreshTokenInput {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}

export async function createRefreshToken(db: Db, input: CreateRefreshTokenInput): Promise<void> {
  await query(
    db,
    'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES ($1, $2, $3)',
    [input.userId, input.tokenHash, input.expiresAt],
  );
}

export async function findRefreshTokenByHash(
  db: Db,
  tokenHash: string,
): Promise<RefreshTokenRow | undefined> {
  const result = await query<RefreshTokenRow>(
    db,
    'SELECT * FROM refresh_tokens WHERE token_hash = $1',
    [tokenHash],
  );
  return result.rows[0];
}

export async function revokeRefreshTokenById(db: Db, id: string): Promise<boolean> {
  const result = await query(
    db,
    'UPDATE refresh_tokens SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL RETURNING id',
    [id],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function revokeRefreshTokenByHash(db: Db, tokenHash: string): Promise<boolean> {
  const result = await query(
    db,
    `UPDATE refresh_tokens
     SET revoked_at = now()
     WHERE token_hash = $1 AND revoked_at IS NULL
     RETURNING id`,
    [tokenHash],
  );
  return (result.rowCount ?? 0) > 0;
}

/**
 * Отзывает все активные refresh-токены пользователя.
 * Если передан exceptTokenHash, токен с этим хешем остаётся активным (текущая сессия).
 */
export async function revokeAllUserRefreshTokens(
  db: Db,
  userId: string,
  exceptTokenHash?: string,
): Promise<number> {
  if (exceptTokenHash !== undefined) {
    const result = await query(
      db,
      `UPDATE refresh_tokens
       SET revoked_at = now()
       WHERE user_id = $1 AND revoked_at IS NULL AND token_hash::text <> $2`,
      [userId, exceptTokenHash],
    );
    return result.rowCount ?? 0;
  }

  const result = await query(
    db,
    'UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
    [userId],
  );
  return result.rowCount ?? 0;
}
