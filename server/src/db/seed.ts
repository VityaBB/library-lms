import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { env } from '../config/env.js';
import { logger } from '../shared/logger.js';
import { hashPassword } from '../shared/password.js';
import {
  DEMO_AUTHORS,
  DEMO_BOOKS,
  DEMO_GENRES,
  DEMO_LIBRARIAN,
  DEMO_READERS,
  demoBookIsbn,
  demoReaderEmail,
} from './demoData.js';
import { pool, query, withTransaction } from './pool.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const COPIES_PER_BOOK = 3;
const HISTORY_LOANS_COUNT = 500;

export interface SeedAdminResult {
  email: string;
  created: boolean;
}

export interface DemoSeedResult {
  seeded: boolean;
  counts?: {
    users: number;
    genres: number;
    authors: number;
    books: number;
    copies: number;
    loans: number;
    reservations: number;
  };
}

type IdRow = { id: string };

/**
 * Идемпотентно создаёт администратора из переменных SEED_ADMIN_*.
 * Если пользователь с таким email уже существует, ничего не меняет.
 */
export async function seedAdmin(): Promise<SeedAdminResult> {
  const email = env.SEED_ADMIN_EMAIL.trim().toLowerCase();

  const existing = await query<IdRow>(pool, 'SELECT id FROM users WHERE email = $1', [email]);
  if ((existing.rowCount ?? 0) > 0) {
    return { email, created: false };
  }

  const passwordHash = await hashPassword(env.SEED_ADMIN_PASSWORD);
  const inserted = await query<IdRow>(
    pool,
    `INSERT INTO users (email, password_hash, full_name, role, is_active)
     VALUES ($1, $2, $3, 'admin', TRUE)
     ON CONFLICT (email) DO NOTHING
     RETURNING id`,
    [email, passwordHash, env.SEED_ADMIN_FULL_NAME],
  );

  return { email, created: (inserted.rowCount ?? 0) > 0 };
}

/**
 * Идемпотентно создаёт демонстрационный набор данных (T6.6):
 * библиотекарь и 15 читателей, 10 жанров, 20 авторов, 100 книг, 300 экземпляров,
 * 535 выдач (35 активных, включая 5 просроченных, и 500 возвращённых) и 10 активных броней.
 * Повторный запуск определяется по наличию первого демо-читателя и ничего не меняет.
 */
export async function seedDemoData(): Promise<DemoSeedResult> {
  const marker = await query<IdRow>(pool, 'SELECT id FROM users WHERE email = $1', [
    demoReaderEmail(0),
  ]);
  if ((marker.rowCount ?? 0) > 0) {
    return { seeded: false };
  }

  // Один хеш для всех демо-учётных записей: пароль задаётся SEED_ADMIN_PASSWORD (по умолчанию bubich1234).
  const demoPasswordHash = await hashPassword(env.SEED_ADMIN_PASSWORD);
  const now = Date.now();

  await withTransaction(async (client) => {
    const adminResult = await query<IdRow>(
      client,
      'SELECT id FROM users WHERE role = $1 ORDER BY created_at ASC LIMIT 1',
      ['admin'],
    );
    const adminId = adminResult.rows[0]?.id;
    if (!adminId) {
      throw new Error('Сначала должен существовать администратор (seedAdmin)');
    }

    const librarianInsert = await query<IdRow>(
      client,
      `INSERT INTO users (email, password_hash, full_name, role, is_active)
       VALUES ($1, $2, $3, 'admin', TRUE)
       RETURNING id`,
      [DEMO_LIBRARIAN.email, demoPasswordHash, DEMO_LIBRARIAN.fullName],
    );
    const librarianId = librarianInsert.rows[0]?.id;
    if (!librarianId) {
      throw new Error('Не удалось создать библиотекаря');
    }

    const readerIds: string[] = [];
    for (let index = 0; index < DEMO_READERS.length; index += 1) {
      const reader = DEMO_READERS[index];
      if (!reader) {
        continue;
      }
      const inserted = await query<IdRow>(
        client,
        `INSERT INTO users (email, password_hash, full_name, phone, role, is_active)
         VALUES ($1, $2, $3, $4, 'reader', TRUE)
         RETURNING id`,
        [demoReaderEmail(index), demoPasswordHash, reader.fullName, reader.phone],
      );
      const id = inserted.rows[0]?.id;
      if (!id) {
        throw new Error(`Не удалось создать читателя ${reader.fullName}`);
      }
      readerIds.push(id);
    }

    const genreIds: string[] = [];
    for (const genreName of DEMO_GENRES) {
      const inserted = await query<IdRow>(
        client,
        'INSERT INTO genres (name) VALUES ($1) RETURNING id',
        [genreName],
      );
      const id = inserted.rows[0]?.id;
      if (!id) {
        throw new Error(`Не удалось создать жанр ${genreName}`);
      }
      genreIds.push(id);
    }

    const authorIds: string[] = [];
    for (const author of DEMO_AUTHORS) {
      const inserted = await query<IdRow>(
        client,
        `INSERT INTO authors (first_name, last_name, bio, birth_year)
         VALUES ($1, $2, $3, $4)
         RETURNING id`,
        [author.firstName, author.lastName, author.bio, author.birthYear],
      );
      const id = inserted.rows[0]?.id;
      if (!id) {
        throw new Error(`Не удалось создать автора ${author.lastName}`);
      }
      authorIds.push(id);
    }

    const bookIds: string[] = [];
    const copyIds: string[][] = [];
    let copyCounter = 0;
    const conditions = ['good', 'new', 'fair'] as const;

    for (let bookIndex = 0; bookIndex < DEMO_BOOKS.length; bookIndex += 1) {
      const book = DEMO_BOOKS[bookIndex];
      if (!book) {
        continue;
      }

      const genreId = genreIds[book.genreIndex];
      const authorId = authorIds[book.authorIndex];
      if (!genreId || !authorId) {
        throw new Error(`Некорректные ссылки в демо-книге ${book.title}`);
      }

      const insertedBook = await query<IdRow>(
        client,
        `INSERT INTO books (title, isbn, description, publication_year, publisher, genre_id, cover_url)
         VALUES ($1, $2, $3, $4, $5, $6, NULL)
         RETURNING id`,
        [
          book.title,
          demoBookIsbn(bookIndex),
          `${book.title} — демонстрационное издание из фонда библиотеки.`,
          book.publicationYear,
          book.publisher,
          genreId,
        ],
      );
      const bookId = insertedBook.rows[0]?.id;
      if (!bookId) {
        throw new Error(`Не удалось создать книгу ${book.title}`);
      }
      bookIds.push(bookId);

      await query(client, 'INSERT INTO book_authors (book_id, author_id) VALUES ($1, $2)', [
        bookId,
        authorId,
      ]);

      const bookCopyIds: string[] = [];
      for (let copyIndex = 0; copyIndex < COPIES_PER_BOOK; copyIndex += 1) {
        copyCounter += 1;
        const insertedCopy = await query<IdRow>(
          client,
          `INSERT INTO book_copies (book_id, inventory_number, status, condition)
           VALUES ($1, $2, 'available', $3)
           RETURNING id`,
          [
            bookId,
            `INV-${String(copyCounter).padStart(5, '0')}`,
            conditions[copyIndex % conditions.length],
          ],
        );
        const copyId = insertedCopy.rows[0]?.id;
        if (!copyId) {
          throw new Error('Не удалось создать экземпляр книги');
        }
        bookCopyIds.push(copyId);
      }
      copyIds.push(bookCopyIds);
    }

    const createLoan = async (input: {
      copyId: string;
      readerId: string;
      issuedBy: string;
      issuedAt: Date;
      dueAt: Date;
      returnedAt?: Date | null;
      renewedCount?: 0 | 1;
      status: 'active' | 'returned';
    }): Promise<string> => {
      const inserted = await query<IdRow>(
        client,
        `INSERT INTO loans (copy_id, reader_id, issued_by, issued_at, due_at, returned_at, renewed_count, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          input.copyId,
          input.readerId,
          input.issuedBy,
          input.issuedAt,
          input.dueAt,
          input.returnedAt ?? null,
          input.renewedCount ?? 0,
          input.status,
        ],
      );
      const id = inserted.rows[0]?.id;
      if (!id) {
        throw new Error('Не удалось создать демонстрационную выдачу');
      }
      return id;
    };

    const markCopyLoaned = async (copyId: string): Promise<void> => {
      await query(client, "UPDATE book_copies SET status = 'loaned' WHERE id = $1", [copyId]);
    };

    const pickReader = (index: number): string => {
      const readerId =
        readerIds[((index % readerIds.length) + readerIds.length) % readerIds.length];
      if (!readerId) {
        throw new Error('Нет демонстрационных читателей');
      }
      return readerId;
    };

    const pickCopy = (bookIndex: number, copyIndex: number): string => {
      const copyId = copyIds[bookIndex]?.[copyIndex];
      if (!copyId) {
        throw new Error(`Не найден экземпляр ${bookIndex}/${copyIndex}`);
      }
      return copyId;
    };

    const pickBook = (bookIndex: number): string => {
      const bookId = bookIds[bookIndex];
      if (!bookId) {
        throw new Error(`Не найдена книга ${bookIndex}`);
      }
      return bookId;
    };

    // Активные выдачи в срок: книги 0–14, первый экземпляр.
    for (let bookIndex = 0; bookIndex < 15; bookIndex += 1) {
      const issuedAt = new Date(now - (1 + (bookIndex % 7)) * DAY_MS);
      const dueAt = new Date(issuedAt.getTime() + 14 * DAY_MS);
      const copyId = pickCopy(bookIndex, 0);
      await createLoan({
        copyId,
        readerId: pickReader(bookIndex),
        issuedBy: bookIndex % 2 === 0 ? adminId : librarianId,
        issuedAt,
        dueAt,
        renewedCount: bookIndex % 3 === 0 ? 1 : 0,
        status: 'active',
      });
      await markCopyLoaned(copyId);
    }

    // Просроченные активные выдачи: книги 15–19, первый экземпляр.
    for (let offset = 0; offset < 5; offset += 1) {
      const bookIndex = 15 + offset;
      const issuedAt = new Date(now - 25 * DAY_MS - (offset % 3) * HOUR_MS);
      const dueAt = new Date(issuedAt.getTime() + 14 * DAY_MS);
      const copyId = pickCopy(bookIndex, 0);
      await createLoan({
        copyId,
        readerId: pickReader(offset),
        issuedBy: offset % 2 === 0 ? librarianId : adminId,
        issuedAt,
        dueAt,
        status: 'active',
      });
      await markCopyLoaned(copyId);
    }

    // Книги 20–24 полностью выданы (3 экземпляра) и имеют активные брони в очереди.
    for (let offset = 0; offset < 5; offset += 1) {
      const bookIndex = 20 + offset;
      const baseReaderOffset = offset * 3;

      for (let copyIndex = 0; copyIndex < COPIES_PER_BOOK; copyIndex += 1) {
        const issuedAt = new Date(now - (2 + copyIndex) * DAY_MS);
        const dueAt = new Date(issuedAt.getTime() + 14 * DAY_MS);
        const copyId = pickCopy(bookIndex, copyIndex);
        await createLoan({
          copyId,
          readerId: pickReader(baseReaderOffset + copyIndex),
          issuedBy: copyIndex % 2 === 0 ? adminId : librarianId,
          issuedAt,
          dueAt,
          status: 'active',
        });
        await markCopyLoaned(copyId);
      }

      const reservationReaders = [baseReaderOffset + 5, baseReaderOffset + 8];
      for (let queueIndex = 0; queueIndex < reservationReaders.length; queueIndex += 1) {
        const createdAt = new Date(now - (offset + 2 - queueIndex) * HOUR_MS);
        const expiresAt = new Date(createdAt.getTime() + 7 * DAY_MS);
        await query(
          client,
          `INSERT INTO reservations (book_id, reader_id, status, created_at, expires_at)
           VALUES ($1, $2, 'active', $3, $4)`,
          [
            pickBook(bookIndex),
            pickReader(reservationReaders[queueIndex] ?? 0),
            createdAt,
            expiresAt,
          ],
        );
      }
    }

    // Списанные экземпляры: книги 50–54, третий экземпляр.
    for (let bookIndex = 50; bookIndex < 55; bookIndex += 1) {
      await query(
        client,
        "UPDATE book_copies SET status = 'written_off', condition = 'poor' WHERE id = $1",
        [pickCopy(bookIndex, 2)],
      );
    }

    // История возвратов: 500 возвращённых выдач по всем доступным экземплярам.
    const availableCopiesResult = await query<IdRow>(
      client,
      "SELECT id FROM book_copies WHERE status = 'available' ORDER BY inventory_number ASC",
    );
    const historicalCopyIds = availableCopiesResult.rows.map((row) => row.id);
    if (historicalCopyIds.length === 0) {
      throw new Error('Нет доступных экземпляров для истории выдач');
    }

    for (let index = 0; index < HISTORY_LOANS_COUNT; index += 1) {
      const copyId = historicalCopyIds[index % historicalCopyIds.length];
      if (!copyId) {
        continue;
      }
      const issuedAt = new Date(now - (65 - (index % 45)) * DAY_MS - (index % 24) * HOUR_MS);
      const dueAt = new Date(issuedAt.getTime() + 14 * DAY_MS);
      const returnedAt = new Date(
        issuedAt.getTime() + (7 + (index % 10)) * DAY_MS + (index % 8) * HOUR_MS,
      );
      await createLoan({
        copyId,
        readerId: pickReader(index * 7 + 3),
        issuedBy: index % 2 === 0 ? adminId : librarianId,
        issuedAt,
        dueAt,
        returnedAt,
        renewedCount: index % 4 === 0 ? 1 : 0,
        status: 'returned',
      });
    }
  });

  const countsResult = await query<{
    users: string;
    genres: string;
    authors: string;
    books: string;
    copies: string;
    loans: string;
    reservations: string;
  }>(
    pool,
    `SELECT
       (SELECT COUNT(*)::text FROM users) AS users,
       (SELECT COUNT(*)::text FROM genres) AS genres,
       (SELECT COUNT(*)::text FROM authors) AS authors,
       (SELECT COUNT(*)::text FROM books) AS books,
       (SELECT COUNT(*)::text FROM book_copies) AS copies,
       (SELECT COUNT(*)::text FROM loans) AS loans,
       (SELECT COUNT(*)::text FROM reservations) AS reservations`,
  );
  const countsRow = countsResult.rows[0];

  return {
    seeded: true,
    counts: {
      users: Number(countsRow?.users ?? '0'),
      genres: Number(countsRow?.genres ?? '0'),
      authors: Number(countsRow?.authors ?? '0'),
      books: Number(countsRow?.books ?? '0'),
      copies: Number(countsRow?.copies ?? '0'),
      loans: Number(countsRow?.loans ?? '0'),
      reservations: Number(countsRow?.reservations ?? '0'),
    },
  };
}

export interface SeedAllResult {
  admin: SeedAdminResult;
  demo: DemoSeedResult;
}

export async function seedAll(): Promise<SeedAllResult> {
  const admin = await seedAdmin();
  const demo = await seedDemoData();
  return { admin, demo };
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  try {
    const result = await seedAll();
    if (result.demo.seeded) {
      logger.info(
        { admin: result.admin, counts: result.demo.counts },
        'Демонстрационные данные созданы',
      );
    } else if (result.admin.created) {
      logger.info(
        { admin: result.admin },
        'Администратор создан; демонстрационные данные уже существуют — изменений нет',
      );
    } else {
      logger.info({ admin: result.admin }, 'Данные уже актуальны — изменений нет');
    }
  } catch (error) {
    logger.error({ err: error }, error instanceof Error ? error.message : 'Ошибка выполнения seed');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
