import type {
  AuthorsQuery,
  BooksQuery,
  LoansQuery,
  MyLoansQuery,
  MyReservationsQuery,
  ReservationsQuery,
  UsersQuery,
} from '../types/api';

export const queryKeys = {
  me: ['me'] as const,
  books: (filters: BooksQuery) => ['books', filters] as const,
  book: (id: string) => ['book', id] as const,
  copies: (bookId: string) => ['copies', bookId] as const,
  authors: (filters: AuthorsQuery) => ['authors', filters] as const,
  genres: ['genres'] as const,
  myLoans: (filters: MyLoansQuery) => ['myLoans', filters] as const,
  myReservations: (filters: MyReservationsQuery) => ['myReservations', filters] as const,
  loans: (filters: LoansQuery) => ['loans', filters] as const,
  reservations: (filters: ReservationsQuery) => ['reservations', filters] as const,
  users: (filters: UsersQuery) => ['users', filters] as const,
  user: (id: string) => ['user', id] as const,
  reportSummary: ['reportSummary'] as const,
};
