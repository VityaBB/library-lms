import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { pool, query } from '../db/pool.js';
import type { LoanDto, ReservationDto } from '../shared/dto.js';
import type { PublicUser, UserRole } from '../shared/user.js';
import {
  bearer,
  bodyAs,
  createUser,
  DEFAULT_PASSWORD,
  loginAs,
  type AuthResponseBody,
  type ErrorPayload,
  type UserResponseBody,
} from './helpers.js';

const app = createApp();

interface Actor {
  user: { id: string; email: string; password: string; role: UserRole; fullName: string };
  accessToken: string;
  refreshCookiePair: string;
}

async function createActor(
  role: UserRole,
  overrides: { email: string; fullName: string; password?: string },
): Promise<Actor> {
  const password = overrides.password ?? DEFAULT_PASSWORD;
  const user = await createUser({
    email: overrides.email,
    fullName: overrides.fullName,
    role,
    password,
  });
  const login = await loginAs(app, user.email, password);
  return {
    user: { ...user, password },
    accessToken: login.accessToken,
    refreshCookiePair: login.refreshCookiePair,
  };
}

let adminActor: Actor;
let readerActor: Actor;

beforeEach(async () => {
  adminActor = await createActor('admin', {
    email: 'admin@example.com',
    fullName: 'Главный Администратор',
  });
  readerActor = await createActor('reader', {
    email: 'reader@example.com',
    fullName: 'Пётр Читатель',
  });
});

interface UserDetailsBody {
  data: PublicUser & {
    activeLoansCount: number;
    overdueLoansCount: number;
    activeReservationsCount: number;
    activeLoans: LoanDto[];
    activeReservations: ReservationDto[];
  };
}

interface UsersListBody {
  data: PublicUser[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

async function insertReturningId(sql: string, params: unknown[] = []): Promise<string> {
  const result = await query<{ id: string }>(pool, sql, params);
  const id = result.rows[0]?.id;
  if (!id) {
    throw new Error('Не удалось вставить тестовые данные');
  }
  return id;
}

describe('GET /api/users/me', () => {
  it('returns the current user for reader and admin', async () => {
    const readerResponse = await request(app)
      .get('/api/users/me')
      .set('Authorization', bearer(readerActor.accessToken));
    expect(readerResponse.status).toBe(200);
    expect(bodyAs<UserResponseBody>(readerResponse).data).toMatchObject({
      id: readerActor.user.id,
      email: 'reader@example.com',
      role: 'reader',
      fullName: 'Пётр Читатель',
    });

    const adminResponse = await request(app)
      .get('/api/users/me')
      .set('Authorization', bearer(adminActor.accessToken));
    expect(adminResponse.status).toBe(200);
    expect(bodyAs<UserResponseBody>(adminResponse).data).toMatchObject({
      id: adminActor.user.id,
      role: 'admin',
    });
  });
});

describe('PATCH /api/users/me', () => {
  it('updates own fullName and phone, allows clearing phone and rejects invalid payloads', async () => {
    const updated = await request(app)
      .patch('/api/users/me')
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ fullName: 'Пётр Петрович', phone: '+375291234567' });
    expect(updated.status).toBe(200);
    expect(bodyAs<UserResponseBody>(updated).data).toMatchObject({
      fullName: 'Пётр Петрович',
      phone: '+375291234567',
    });

    const cleared = await request(app)
      .patch('/api/users/me')
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ phone: null });
    expect(cleared.status).toBe(200);
    expect(bodyAs<UserResponseBody>(cleared).data.phone).toBeNull();

    const dbUser = await query<{ full_name: string; phone: string | null; role: string }>(
      pool,
      'SELECT full_name, phone, role FROM users WHERE id = $1',
      [readerActor.user.id],
    );
    expect(dbUser.rows[0]).toMatchObject({
      full_name: 'Пётр Петрович',
      phone: null,
      role: 'reader',
    });

    const empty = await request(app)
      .patch('/api/users/me')
      .set('Authorization', bearer(readerActor.accessToken))
      .send({});
    expect(empty.status).toBe(400);
    expect(bodyAs<ErrorPayload>(empty).error.code).toBe('VALIDATION_ERROR');

    const escalation = await request(app)
      .patch('/api/users/me')
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ role: 'admin' });
    expect(escalation.status).toBe(400);
    expect(bodyAs<ErrorPayload>(escalation).error.code).toBe('VALIDATION_ERROR');

    const badPhone = await request(app)
      .patch('/api/users/me')
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ phone: '12' });
    expect(badPhone.status).toBe(400);
    expect(bodyAs<ErrorPayload>(badPhone).error.details).toContainEqual(
      expect.objectContaining({ path: 'phone' }),
    );
  });
});

describe('POST /api/users/me/password', () => {
  it('validates current password and revokes other sessions while keeping the current one', async () => {
    const wrong = await request(app)
      .post('/api/users/me/password')
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ currentPassword: 'WrongPass123', newPassword: 'NewReader12345' });
    expect(wrong.status).toBe(400);
    expect(bodyAs<ErrorPayload>(wrong).error).toMatchObject({ code: 'INVALID_CURRENT_PASSWORD' });

    const weak = await request(app)
      .post('/api/users/me/password')
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ currentPassword: DEFAULT_PASSWORD, newPassword: 'short' });
    expect(weak.status).toBe(400);
    expect(bodyAs<ErrorPayload>(weak).error.code).toBe('VALIDATION_ERROR');

    const secondSession = await loginAs(app, readerActor.user.email, readerActor.user.password);

    const changed = await request(app)
      .post('/api/users/me/password')
      .set('Authorization', bearer(readerActor.accessToken))
      .set('Cookie', readerActor.refreshCookiePair)
      .send({ currentPassword: DEFAULT_PASSWORD, newPassword: 'NewReader12345' });
    expect(changed.status).toBe(204);

    const oldPasswordLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: readerActor.user.email, password: DEFAULT_PASSWORD });
    expect(oldPasswordLogin.status).toBe(401);

    const newPasswordLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: readerActor.user.email, password: 'NewReader12345' });
    expect(newPasswordLogin.status).toBe(200);

    // Текущая сессия (переданная в cookie при смене пароля) остаётся активной.
    const keptCurrent = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', readerActor.refreshCookiePair);
    expect(keptCurrent.status).toBe(200);
    expect(bodyAs<{ data: { accessToken: string } }>(keptCurrent).data.accessToken).toBeTypeOf(
      'string',
    );

    // Остальные сессии отозваны: попытка обновления по второй cookie отклоняется.
    const revokedOther = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', secondSession.refreshCookiePair);
    expect(revokedOther.status).toBe(401);
  });

  it('revokes all refresh sessions when password is changed without a refresh cookie', async () => {
    const secondSession = await loginAs(app, readerActor.user.email, readerActor.user.password);

    const changed = await request(app)
      .post('/api/users/me/password')
      .set('Authorization', bearer(readerActor.accessToken))
      .send({ currentPassword: DEFAULT_PASSWORD, newPassword: 'NewReader12345' });
    expect(changed.status).toBe(204);

    const firstRefresh = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', readerActor.refreshCookiePair);
    const secondRefresh = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', secondSession.refreshCookiePair);
    expect(firstRefresh.status).toBe(401);
    expect(secondRefresh.status).toBe(401);
  });
});

describe('GET /api/users', () => {
  it('supports search, filters, sorting, pagination and rejects invalid query params', async () => {
    await createUser({ email: 'anna@example.com', fullName: 'Анна Иванова', role: 'reader' });
    await createUser({
      email: 'boris@example.com',
      fullName: 'Борис Петров',
      role: 'reader',
      isActive: false,
    });
    await createUser({ email: 'clara@example.com', fullName: 'Клара Смирнова', role: 'reader' });

    const searched = await request(app)
      .get('/api/users')
      .query({
        role: 'reader',
        isActive: 'true',
        q: 'иван',
        page: '1',
        limit: '1',
        sort: 'fullName',
        order: 'asc',
      })
      .set('Authorization', bearer(adminActor.accessToken));
    expect(searched.status).toBe(200);
    const searchedBody = bodyAs<UsersListBody>(searched);
    expect(searchedBody.data).toHaveLength(1);
    expect(searchedBody.data[0]).toMatchObject({ email: 'anna@example.com' });
    expect(searchedBody.data[0]).not.toHaveProperty('password_hash');
    expect(searchedBody.meta).toEqual({ page: 1, limit: 1, total: 1, totalPages: 1 });

    const paged = await request(app)
      .get('/api/users?page=1&limit=2&sort=email&order=asc')
      .set('Authorization', bearer(adminActor.accessToken));
    expect(paged.status).toBe(200);
    const pagedBody = bodyAs<UsersListBody>(paged);
    expect(pagedBody.data).toHaveLength(2);
    expect(pagedBody.meta).toEqual({ page: 1, limit: 2, total: 5, totalPages: 3 });
    expect(pagedBody.data.map((user) => user.email)).toEqual([
      'admin@example.com',
      'anna@example.com',
    ]);

    const inactive = await request(app)
      .get('/api/users?isActive=false')
      .set('Authorization', bearer(adminActor.accessToken));
    expect(inactive.status).toBe(200);
    const inactiveBody = bodyAs<UsersListBody>(inactive);
    expect(inactiveBody.data).toHaveLength(1);
    expect(inactiveBody.data[0]?.email).toBe('boris@example.com');

    const badLimit = await request(app)
      .get('/api/users?limit=101')
      .set('Authorization', bearer(adminActor.accessToken));
    expect(badLimit.status).toBe(400);
    const badLimitBody = bodyAs<ErrorPayload>(badLimit);
    expect(badLimitBody.error.code).toBe('VALIDATION_ERROR');
    expect(badLimitBody.error.details).toContainEqual(expect.objectContaining({ path: 'limit' }));

    const badBoolean = await request(app)
      .get('/api/users?isActive=yes')
      .set('Authorization', bearer(adminActor.accessToken));
    expect(badBoolean.status).toBe(400);
    expect(bodyAs<ErrorPayload>(badBoolean).error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/users', () => {
  it('creates users with chosen default role, enforces unique email and validates input', async () => {
    const createdAdmin = await request(app)
      .post('/api/users')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({
        email: 'New.Admin@Example.com',
        password: 'AdminPass123',
        fullName: 'Новый Администратор',
        role: 'admin',
      });
    expect(createdAdmin.status).toBe(201);
    const createdAdminBody = bodyAs<UserResponseBody>(createdAdmin);
    expect(createdAdminBody.data).toMatchObject({
      email: 'new.admin@example.com',
      fullName: 'Новый Администратор',
      role: 'admin',
      isActive: true,
    });
    await expect(loginAs(app, 'new.admin@example.com', 'AdminPass123')).resolves.toMatchObject({
      user: { role: 'admin' },
    });

    const createdReader = await request(app)
      .post('/api/users')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({
        email: 'new.reader@example.com',
        password: 'ReaderPass123',
        fullName: 'Новый Читатель',
      });
    expect(createdReader.status).toBe(201);
    expect(bodyAs<UserResponseBody>(createdReader).data.role).toBe('reader');

    const duplicate = await request(app)
      .post('/api/users')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({
        email: 'new.admin@example.com',
        password: 'AdminPass123',
        fullName: 'Дубликат',
      });
    expect(duplicate.status).toBe(409);
    expect(bodyAs<ErrorPayload>(duplicate).error).toMatchObject({
      code: 'EMAIL_ALREADY_EXISTS',
      details: [],
    });

    const weak = await request(app)
      .post('/api/users')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ email: 'weak@example.com', password: 'short', fullName: 'Слабый' });
    expect(weak.status).toBe(400);
    expect(bodyAs<ErrorPayload>(weak).error.code).toBe('VALIDATION_ERROR');

    const invalidRole = await request(app)
      .post('/api/users')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({
        email: 'role@example.com',
        password: 'ReaderPass123',
        fullName: 'Неверная Роль',
        role: 'superadmin',
      });
    expect(invalidRole.status).toBe(400);
    expect(bodyAs<ErrorPayload>(invalidRole).error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/users/:id', () => {
  it('returns user details with active loans and reservations', async () => {
    const initial = await request(app)
      .get(`/api/users/${readerActor.user.id}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(initial.status).toBe(200);
    const initialBody = bodyAs<UserDetailsBody>(initial);
    expect(initialBody.data).toMatchObject({
      id: readerActor.user.id,
      activeLoansCount: 0,
      overdueLoansCount: 0,
      activeReservationsCount: 0,
      activeLoans: [],
      activeReservations: [],
    });

    const bookId = await insertReturningId(
      "INSERT INTO books (title) VALUES ('Тестовая книга') RETURNING id",
    );
    const copyId = await insertReturningId(
      `INSERT INTO book_copies (book_id, inventory_number, status)
       VALUES ($1, 'INV-TEST-1', 'loaned') RETURNING id`,
      [bookId],
    );
    const loanId = await insertReturningId(
      `INSERT INTO loans (copy_id, reader_id, issued_by, due_at, status)
       VALUES ($1, $2, $3, now() + interval '14 days', 'active') RETURNING id`,
      [copyId, readerActor.user.id, adminActor.user.id],
    );
    await insertReturningId(
      `INSERT INTO reservations (book_id, reader_id, expires_at)
       VALUES ($1, $2, now() + interval '7 days') RETURNING id`,
      [bookId, readerActor.user.id],
    );

    const withActivity = await request(app)
      .get(`/api/users/${readerActor.user.id}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(withActivity.status).toBe(200);
    const activityBody = bodyAs<UserDetailsBody>(withActivity);
    expect(activityBody.data).toMatchObject({
      activeLoansCount: 1,
      overdueLoansCount: 0,
      activeReservationsCount: 1,
    });
    expect(activityBody.data.activeLoans[0]).toMatchObject({
      id: loanId,
      copyId,
      readerId: readerActor.user.id,
      issuedBy: adminActor.user.id,
      status: 'active',
      renewedCount: 0,
      isOverdue: false,
      copy: { id: copyId, inventoryNumber: 'INV-TEST-1' },
      book: { id: bookId, title: 'Тестовая книга' },
      reader: { id: readerActor.user.id, fullName: 'Пётр Читатель', email: 'reader@example.com' },
    });
    expect(activityBody.data.activeReservations[0]).toMatchObject({
      bookId,
      readerId: readerActor.user.id,
      status: 'active',
      fulfilledLoanId: null,
      readyForPickup: false,
      book: { id: bookId, title: 'Тестовая книга' },
    });

    // Сдвигаем и дату выдачи, и срок возврата, чтобы не нарушить CHECK (due_at > issued_at).
    await query(
      pool,
      "UPDATE loans SET issued_at = now() - interval '10 days', due_at = now() - interval '1 day' WHERE id = $1",
      [loanId],
    );
    const overdue = await request(app)
      .get(`/api/users/${readerActor.user.id}`)
      .set('Authorization', bearer(adminActor.accessToken));
    const overdueBody = bodyAs<UserDetailsBody>(overdue);
    expect(overdueBody.data.overdueLoansCount).toBe(1);
    expect(overdueBody.data.activeLoans[0]?.isOverdue).toBe(true);

    await query(
      pool,
      `INSERT INTO book_copies (book_id, inventory_number, status)
       VALUES ($1, 'INV-TEST-2', 'available')`,
      [bookId],
    );
    const ready = await request(app)
      .get(`/api/users/${readerActor.user.id}`)
      .set('Authorization', bearer(adminActor.accessToken));
    expect(bodyAs<UserDetailsBody>(ready).data.activeReservations[0]?.readyForPickup).toBe(true);

    const unknown = await request(app)
      .get('/api/users/00000000-0000-4000-8000-000000000000')
      .set('Authorization', bearer(adminActor.accessToken));
    expect(unknown.status).toBe(404);
    expect(bodyAs<ErrorPayload>(unknown).error).toMatchObject({ code: 'NOT_FOUND' });

    const badId = await request(app)
      .get('/api/users/not-a-uuid')
      .set('Authorization', bearer(adminActor.accessToken));
    expect(badId.status).toBe(400);
    expect(bodyAs<ErrorPayload>(badId).error.code).toBe('VALIDATION_ERROR');
  });
});

describe('PATCH /api/users/:id', () => {
  it('blocks and unblocks a reader, revokes sessions and applies role changes immediately', async () => {
    const blocked = await request(app)
      .patch(`/api/users/${readerActor.user.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ isActive: false });
    expect(blocked.status).toBe(200);
    expect(bodyAs<UserResponseBody>(blocked).data.isActive).toBe(false);

    const meBlocked = await request(app)
      .get('/api/users/me')
      .set('Authorization', bearer(readerActor.accessToken));
    expect(meBlocked.status).toBe(403);
    expect(bodyAs<ErrorPayload>(meBlocked).error).toMatchObject({ code: 'USER_BLOCKED' });

    const refreshBlocked = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', readerActor.refreshCookiePair);
    expect(refreshBlocked.status).toBe(401);

    const loginBlocked = await request(app)
      .post('/api/auth/login')
      .send({ email: readerActor.user.email, password: readerActor.user.password });
    expect(loginBlocked.status).toBe(403);
    expect(bodyAs<ErrorPayload>(loginBlocked).error.code).toBe('USER_BLOCKED');

    const unblocked = await request(app)
      .patch(`/api/users/${readerActor.user.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ isActive: true });
    expect(unblocked.status).toBe(200);
    expect(bodyAs<UserResponseBody>(unblocked).data.isActive).toBe(true);

    const relogin = await request(app)
      .post('/api/auth/login')
      .send({ email: readerActor.user.email, password: readerActor.user.password });
    expect(relogin.status).toBe(200);
    const freshToken = bodyAs<AuthResponseBody>(relogin).data.accessToken;

    const promote = await request(app)
      .patch(`/api/users/${readerActor.user.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ role: 'admin' });
    expect(promote.status).toBe(200);
    expect(bodyAs<UserResponseBody>(promote).data.role).toBe('admin');

    // Роль читается из БД на каждом запросе, поэтому старый access-токен уже действует как admin.
    const nowAdmin = await request(app).get('/api/users').set('Authorization', bearer(freshToken));
    expect(nowAdmin.status).toBe(200);

    const invalid = await request(app)
      .patch(`/api/users/${readerActor.user.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ isActive: 'yes' });
    expect(invalid.status).toBe(400);
    expect(bodyAs<ErrorPayload>(invalid).error.code).toBe('VALIDATION_ERROR');

    const empty = await request(app)
      .patch(`/api/users/${readerActor.user.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({});
    expect(empty.status).toBe(400);

    const badId = await request(app)
      .patch('/api/users/not-a-uuid')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ isActive: false });
    expect(badId.status).toBe(400);

    const unknown = await request(app)
      .patch('/api/users/00000000-0000-4000-8000-000000000000')
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ fullName: 'Никто' });
    expect(unknown.status).toBe(404);
    expect(bodyAs<ErrorPayload>(unknown).error.code).toBe('NOT_FOUND');
  });

  it('prevents self-block, self-demotion and removal of the last active admin', async () => {
    const lastAdminBlock = await request(app)
      .patch(`/api/users/${adminActor.user.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ isActive: false });
    expect(lastAdminBlock.status).toBe(409);
    expect(bodyAs<ErrorPayload>(lastAdminBlock).error.code).toBe('LAST_ADMIN');

    const lastAdminDemote = await request(app)
      .patch(`/api/users/${adminActor.user.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ role: 'reader' });
    expect(lastAdminDemote.status).toBe(409);
    expect(bodyAs<ErrorPayload>(lastAdminDemote).error.code).toBe('LAST_ADMIN');

    const stillAdmin = await query<{ role: string; is_active: boolean }>(
      pool,
      'SELECT role, is_active FROM users WHERE id = $1',
      [adminActor.user.id],
    );
    expect(stillAdmin.rows[0]).toEqual({ role: 'admin', is_active: true });

    const secondAdmin = await createActor('admin', {
      email: 'admin2@example.com',
      fullName: 'Второй Администратор',
    });

    const selfBlock = await request(app)
      .patch(`/api/users/${adminActor.user.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ isActive: false });
    expect(selfBlock.status).toBe(409);
    expect(bodyAs<ErrorPayload>(selfBlock).error.code).toBe('CANNOT_BLOCK_SELF');

    const selfDemote = await request(app)
      .patch(`/api/users/${adminActor.user.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ role: 'reader' });
    expect(selfDemote.status).toBe(409);
    expect(bodyAs<ErrorPayload>(selfDemote).error.code).toBe('CANNOT_BLOCK_SELF');

    // Второго администратора можно заблокировать, пока первый остаётся активным.
    const blockSecond = await request(app)
      .patch(`/api/users/${secondAdmin.user.id}`)
      .set('Authorization', bearer(adminActor.accessToken))
      .send({ isActive: false });
    expect(blockSecond.status).toBe(200);
    expect(bodyAs<UserResponseBody>(blockSecond).data.isActive).toBe(false);

    const secondLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: secondAdmin.user.email, password: secondAdmin.user.password });
    expect(secondLogin.status).toBe(403);
    expect(bodyAs<ErrorPayload>(secondLogin).error.code).toBe('USER_BLOCKED');
  });
});

describe('RBAC for /api/users', () => {
  it('denies reader access to admin-only user endpoints with 403 FORBIDDEN', async () => {
    const responses = await Promise.all([
      request(app).get('/api/users').set('Authorization', bearer(readerActor.accessToken)),
      request(app)
        .post('/api/users')
        .set('Authorization', bearer(readerActor.accessToken))
        .send({ email: 'x@example.com', password: 'Password123', fullName: 'X' }),
      request(app)
        .get(`/api/users/${adminActor.user.id}`)
        .set('Authorization', bearer(readerActor.accessToken)),
      request(app)
        .patch(`/api/users/${adminActor.user.id}`)
        .set('Authorization', bearer(readerActor.accessToken))
        .send({ isActive: false }),
    ]);

    for (const response of responses) {
      expect(response.status).toBe(403);
      expect(bodyAs<ErrorPayload>(response).error).toMatchObject({
        code: 'FORBIDDEN',
        details: [],
      });
    }
  });

  it('requires authentication for /api/users endpoints', async () => {
    const response = await request(app).get('/api/users');
    expect(response.status).toBe(401);
    expect(bodyAs<ErrorPayload>(response).error.code).toBe('UNAUTHORIZED');
  });
});
