import type {
  Author,
  Book,
  BookSummary,
  CopySummary,
  Genre,
  Loan,
  PageMeta,
  Reservation,
  User,
  UserSummary,
} from '../types/api';

const ISO_DATE = '2026-12-01T10:00:00.000Z';

export const testReader: User = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'reader@example.com',
  fullName: 'Иван Читатель',
  phone: null,
  role: 'reader',
  isActive: true,
  createdAt: ISO_DATE,
  updatedAt: ISO_DATE,
};

export const testAdmin: User = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'admin@example.com',
  fullName: 'Администратор Библиотеки',
  phone: null,
  role: 'admin',
  isActive: true,
  createdAt: ISO_DATE,
  updatedAt: ISO_DATE,
};

export function makeGenre(overrides: Partial<Genre> = {}): Genre {
  return {
    id: 'genre-1',
    name: 'Классика',
    createdAt: ISO_DATE,
    updatedAt: ISO_DATE,
    ...overrides,
  };
}

export function makeAuthor(overrides: Partial<Author> = {}): Author {
  return {
    id: 'author-1',
    firstName: 'Лев',
    lastName: 'Толстой',
    bio: null,
    birthYear: 1828,
    createdAt: ISO_DATE,
    updatedAt: ISO_DATE,
    ...overrides,
  };
}

export function makeBookSummary(overrides: Partial<BookSummary> = {}): BookSummary {
  return {
    id: 'book-1',
    title: 'Война и мир',
    publicationYear: 1869,
    coverUrl: null,
    ...overrides,
  };
}

export function makeBook(overrides: Partial<Book> = {}): Book {
  return {
    id: 'book-1',
    title: 'Война и мир',
    isbn: '9785171184627',
    description: 'Роман-эпопея Льва Толстого.',
    publicationYear: 1869,
    publisher: 'АСТ',
    genre: makeGenre(),
    coverUrl: null,
    authors: [makeAuthor()],
    availableCopies: 1,
    totalCopies: 2,
    createdAt: ISO_DATE,
    updatedAt: ISO_DATE,
    ...overrides,
  };
}

export function makeUserSummary(overrides: Partial<UserSummary> = {}): UserSummary {
  return {
    id: testReader.id,
    fullName: testReader.fullName,
    email: testReader.email,
    ...overrides,
  };
}

export function makeCopySummary(overrides: Partial<CopySummary> = {}): CopySummary {
  return { id: 'copy-1', inventoryNumber: 'INV-001', ...overrides };
}

export function makeLoan(overrides: Partial<Loan> = {}): Loan {
  return {
    id: 'loan-1',
    copyId: 'copy-1',
    readerId: testReader.id,
    issuedBy: testAdmin.id,
    issuedAt: '2026-12-01T10:00:00.000Z',
    dueAt: '2026-12-15T10:00:00.000Z',
    returnedAt: null,
    renewedCount: 0,
    status: 'active',
    isOverdue: false,
    notes: null,
    copy: makeCopySummary(),
    book: makeBookSummary(),
    reader: makeUserSummary(),
    ...overrides,
  };
}

export function makeReservation(overrides: Partial<Reservation> = {}): Reservation {
  return {
    id: 'reservation-1',
    bookId: 'book-1',
    readerId: testReader.id,
    fulfilledLoanId: null,
    status: 'active',
    createdAt: '2026-12-01T10:00:00.000Z',
    expiresAt: '2026-12-08T10:00:00.000Z',
    readyForPickup: false,
    book: makeBookSummary(),
    reader: makeUserSummary(),
    ...overrides,
  };
}

export function makePageMeta(total: number, overrides: Partial<PageMeta> = {}): PageMeta {
  const limit = overrides.limit ?? 20;
  return {
    page: 1,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
    ...overrides,
  };
}
