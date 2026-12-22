export type UserRole = 'reader' | 'admin';
export type CopyStatus = 'available' | 'loaned' | 'written_off';
export type CopyCondition = 'new' | 'good' | 'fair' | 'poor';
export type LoanStatus = 'active' | 'returned';
export type ReservationStatus = 'active' | 'fulfilled' | 'cancelled' | 'expired';
export type LoanStatusFilter = 'active' | 'returned' | 'overdue';
export type ReservationStatusFilter = ReservationStatus;

export interface Envelope<T> {
  data: T;
}

export interface ListEnvelope<T> {
  data: T[];
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  data: T[];
  meta: PageMeta;
}

export interface ValidationIssue {
  path: string;
  message: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details: ValidationIssue[];
    requestId: string;
  };
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserSummary {
  id: string;
  fullName: string;
  email: string;
}

export interface AuthData {
  accessToken: string;
  user: User;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
}

export interface UpdateMeInput {
  fullName?: string;
  phone?: string | null;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}

export interface Author {
  id: string;
  firstName: string;
  lastName: string;
  bio: string | null;
  birthYear: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface Genre {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface BookSummary {
  id: string;
  title: string;
  publicationYear: number | null;
  coverUrl: string | null;
}

export interface AuthorDetails extends Author {
  books: BookSummary[];
}

export interface Book {
  id: string;
  title: string;
  isbn: string | null;
  description: string | null;
  publicationYear: number | null;
  publisher: string | null;
  genre: Genre | null;
  coverUrl: string | null;
  authors: Author[];
  availableCopies: number;
  totalCopies: number;
  createdAt: string;
  updatedAt: string;
}

export interface CopySummary {
  id: string;
  inventoryNumber: string;
}

export interface Loan {
  id: string;
  copyId: string;
  readerId: string;
  issuedBy: string;
  issuedAt: string;
  dueAt: string;
  returnedAt: string | null;
  renewedCount: 0 | 1;
  status: LoanStatus;
  isOverdue: boolean;
  notes: string | null;
  copy: CopySummary;
  book: BookSummary;
  reader: UserSummary;
}

export interface Reservation {
  id: string;
  bookId: string;
  readerId: string;
  fulfilledLoanId: string | null;
  status: ReservationStatus;
  createdAt: string;
  expiresAt: string;
  readyForPickup: boolean;
  book: BookSummary;
  reader: UserSummary;
}

export type BookSortField = 'title' | 'publicationYear' | 'createdAt';
export type SortOrder = 'asc' | 'desc';

export interface BooksQuery {
  q?: string;
  genreId?: string;
  authorId?: string;
  available?: boolean;
  page?: number;
  limit?: number;
  sort?: BookSortField;
  order?: SortOrder;
}

export interface AuthorsQuery {
  q?: string;
  page?: number;
  limit?: number;
  sort?: 'lastName' | 'firstName';
  order?: 'asc' | 'desc';
}

export interface MyLoansQuery {
  status?: LoanStatusFilter;
  page?: number;
  limit?: number;
}

export interface MyReservationsQuery {
  status?: ReservationStatusFilter;
  page?: number;
  limit?: number;
}

export interface UserDetails extends User {
  activeLoansCount: number;
  overdueLoansCount: number;
  activeReservationsCount: number;
  activeLoans: Loan[];
  activeReservations: Reservation[];
}

export interface CreateUserInput {
  email: string;
  password: string;
  fullName: string;
  phone?: string | null;
  role?: UserRole;
}

export interface UpdateUserInput {
  fullName?: string;
  phone?: string | null;
  isActive?: boolean;
  role?: UserRole;
}

export interface UsersQuery {
  q?: string;
  role?: UserRole;
  isActive?: boolean;
  page?: number;
  limit?: number;
  sort?: 'createdAt' | 'fullName' | 'email';
  order?: SortOrder;
}

export interface AuthorInput {
  firstName: string;
  lastName: string;
  bio?: string | null;
  birthYear?: number | null;
}

export interface GenreInput {
  name: string;
}

export interface BookInput {
  title: string;
  isbn?: string | null;
  description?: string | null;
  publicationYear?: number | null;
  publisher?: string | null;
  genreId?: string | null;
  coverUrl?: string | null;
  authorIds: string[];
}

export interface Copy {
  id: string;
  bookId: string;
  inventoryNumber: string;
  status: CopyStatus;
  condition: CopyCondition;
  createdAt: string;
  updatedAt: string;
}

export interface CopyInput {
  inventoryNumber: string;
  condition?: CopyCondition;
}

export interface CopyUpdateInput {
  inventoryNumber?: string;
  condition?: CopyCondition;
  status?: 'available' | 'written_off';
}

export interface IssueLoanInput {
  copyId: string;
  readerId: string;
  dueAt?: string;
}

export interface LoansQuery {
  status?: LoanStatusFilter;
  readerId?: string;
  bookId?: string;
  q?: string;
  page?: number;
  limit?: number;
  sort?: 'issuedAt' | 'dueAt' | 'returnedAt';
  order?: SortOrder;
}

export interface ReservationsQuery {
  bookId?: string;
  status?: ReservationStatusFilter;
  page?: number;
  limit?: number;
}

export interface ReportSummary {
  books: number;
  copies: number;
  availableCopies: number;
  readers: number;
  activeLoans: number;
  overdueLoans: number;
  activeReservations: number;
  returnedThisMonth: number;
}
