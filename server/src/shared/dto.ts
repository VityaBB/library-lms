export type UserRole = 'reader' | 'admin';
export type LoanStatus = 'active' | 'returned';
export type ReservationStatus = 'active' | 'fulfilled' | 'cancelled' | 'expired';
export type CopyStatus = 'available' | 'loaned' | 'written_off';
export type CopyCondition = 'new' | 'good' | 'fair' | 'poor';

export interface AuthorDto {
  id: string;
  firstName: string;
  lastName: string;
  bio: string | null;
  birthYear: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface GenreDto {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface BookSummaryDto {
  id: string;
  title: string;
  publicationYear: number | null;
  coverUrl: string | null;
}

export interface AuthorDetailsDto extends AuthorDto {
  books: BookSummaryDto[];
}

export interface BookDto {
  id: string;
  title: string;
  isbn: string | null;
  description: string | null;
  publicationYear: number | null;
  publisher: string | null;
  genre: GenreDto | null;
  coverUrl: string | null;
  authors: AuthorDto[];
  availableCopies: number;
  totalCopies: number;
  createdAt: string;
  updatedAt: string;
}

export interface CopyDto {
  id: string;
  bookId: string;
  inventoryNumber: string;
  status: CopyStatus;
  condition: CopyCondition;
  createdAt: string;
  updatedAt: string;
}

export interface UserSummaryDto {
  id: string;
  fullName: string;
  email: string;
}

export interface CopySummaryDto {
  id: string;
  inventoryNumber: string;
}

export interface LoanDto {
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
  copy: CopySummaryDto;
  book: BookSummaryDto;
  reader: UserSummaryDto;
}

export interface ReservationDto {
  id: string;
  bookId: string;
  readerId: string;
  fulfilledLoanId: string | null;
  status: ReservationStatus;
  createdAt: string;
  expiresAt: string;
  readyForPickup: boolean;
  book: BookSummaryDto;
  reader: UserSummaryDto;
}

export interface ReportSummaryDto {
  books: number;
  copies: number;
  availableCopies: number;
  readers: number;
  activeLoans: number;
  overdueLoans: number;
  activeReservations: number;
  returnedThisMonth: number;
}
