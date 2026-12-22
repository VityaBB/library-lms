import { query, type Db } from '../../db/pool.js';
import { getOffset } from '../../shared/pagination.js';
import type { PublicUser, UserRole } from '../../shared/user.js';

export type UserRow = {
  id: string;
  email: string;
  password_hash: string;
  full_name: string;
  phone: string | null;
  role: UserRole;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
};

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function mapUserRow(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
    role: row.role,
    isActive: row.is_active,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

export interface InsertUserInput {
  email: string;
  passwordHash: string;
  fullName: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
}

export async function insertUser(db: Db, input: InsertUserInput): Promise<UserRow> {
  const result = await query<UserRow>(
    db,
    `INSERT INTO users (email, password_hash, full_name, phone, role, is_active)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING *`,
    [input.email, input.passwordHash, input.fullName, input.phone, input.role, input.isActive],
  );

  const row = result.rows[0];
  if (!row) {
    throw new Error('Не удалось создать пользователя');
  }
  return row;
}

export async function findUserByEmail(db: Db, email: string): Promise<UserRow | undefined> {
  const result = await query<UserRow>(db, 'SELECT * FROM users WHERE email = $1', [email]);
  return result.rows[0];
}

export async function findUserById(db: Db, id: string): Promise<UserRow | undefined> {
  const result = await query<UserRow>(db, 'SELECT * FROM users WHERE id = $1', [id]);
  return result.rows[0];
}

function buildAssignments(entries: Array<[string, unknown]>, params: unknown[]): string[] {
  const assignments: string[] = [];
  for (const [column, value] of entries) {
    if (value !== undefined) {
      params.push(value);
      assignments.push(`${column} = $${params.length}`);
    }
  }
  return assignments;
}

export interface ProfilePatch {
  fullName?: string | undefined;
  phone?: string | null | undefined;
}

export async function updateUserProfile(
  db: Db,
  id: string,
  patch: ProfilePatch,
): Promise<UserRow | undefined> {
  const params: unknown[] = [id];
  const entries: Array<[string, unknown]> = [
    ['full_name', patch.fullName],
    ['phone', patch.phone],
  ];
  const assignments = buildAssignments(entries, params);

  if (assignments.length === 0) {
    return findUserById(db, id);
  }

  const result = await query<UserRow>(
    db,
    `UPDATE users SET ${assignments.join(', ')} WHERE id = $1 RETURNING *`,
    params,
  );
  return result.rows[0];
}

export interface AdminUserPatch {
  fullName?: string | undefined;
  phone?: string | null | undefined;
  role?: UserRole | undefined;
  isActive?: boolean | undefined;
}

export async function updateUserAdmin(
  db: Db,
  id: string,
  patch: AdminUserPatch,
): Promise<UserRow | undefined> {
  const params: unknown[] = [id];
  const entries: Array<[string, unknown]> = [
    ['full_name', patch.fullName],
    ['phone', patch.phone],
    ['role', patch.role],
    ['is_active', patch.isActive],
  ];
  const assignments = buildAssignments(entries, params);

  if (assignments.length === 0) {
    return findUserById(db, id);
  }

  const result = await query<UserRow>(
    db,
    `UPDATE users SET ${assignments.join(', ')} WHERE id = $1 RETURNING *`,
    params,
  );
  return result.rows[0];
}

export async function updatePasswordHash(
  db: Db,
  id: string,
  passwordHash: string,
): Promise<boolean> {
  const result = await query(db, 'UPDATE users SET password_hash = $2 WHERE id = $1', [
    id,
    passwordHash,
  ]);
  return (result.rowCount ?? 0) > 0;
}

/** Блокирует строки активных администраторов на время транзакции (защита от гонки при снятии ролей). */
export async function lockActiveAdminIds(db: Db): Promise<string[]> {
  const result = await query<{ id: string }>(
    db,
    "SELECT id FROM users WHERE role = 'admin' AND is_active = TRUE FOR UPDATE",
  );
  return result.rows.map((row) => row.id);
}

export type UserSortField = 'createdAt' | 'fullName' | 'email';

export interface UserListFilters {
  q?: string | undefined;
  role?: UserRole | undefined;
  isActive?: boolean | undefined;
  sort: UserSortField;
  order: 'asc' | 'desc';
  page: number;
  limit: number;
}

const USER_SORT_COLUMNS: Record<UserSortField, string> = {
  createdAt: 'created_at',
  fullName: 'full_name',
  email: 'email',
};

function buildUserFilterSql(filters: Pick<UserListFilters, 'q' | 'role' | 'isActive'>): {
  whereSql: string;
  params: unknown[];
} {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.q) {
    params.push(`%${filters.q}%`);
    conditions.push(`(full_name ILIKE $${params.length} OR email ILIKE $${params.length})`);
  }
  if (filters.role) {
    params.push(filters.role);
    conditions.push(`role = $${params.length}`);
  }
  if (filters.isActive !== undefined) {
    params.push(filters.isActive);
    conditions.push(`is_active = $${params.length}`);
  }

  return {
    whereSql: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params,
  };
}

export async function listUsers(db: Db, filters: UserListFilters): Promise<UserRow[]> {
  const { whereSql, params } = buildUserFilterSql(filters);
  const sortColumn = USER_SORT_COLUMNS[filters.sort];
  const orderSql = filters.order === 'asc' ? 'ASC' : 'DESC';
  params.push(filters.limit, getOffset(filters));

  const result = await query<UserRow>(
    db,
    `SELECT * FROM users
     ${whereSql}
     ORDER BY ${sortColumn} ${orderSql}, id ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  return result.rows;
}

export async function countUsers(
  db: Db,
  filters: Pick<UserListFilters, 'q' | 'role' | 'isActive'>,
): Promise<number> {
  const { whereSql, params } = buildUserFilterSql(filters);
  const result = await query<{ count: string }>(
    db,
    `SELECT COUNT(*)::text AS count FROM users ${whereSql}`,
    params,
  );
  return Number(result.rows[0]?.count ?? '0');
}
