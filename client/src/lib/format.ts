import { ApiError } from '../api/http';

const dateFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

export function formatDate(value: string | null | undefined): string {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormatter.format(date);
}

export function formatAuthors(authors: Array<{ firstName: string; lastName: string }>): string {
  return authors
    .map((author) => `${author.lastName} ${author.firstName}`.trim())
    .filter(Boolean)
    .join(', ');
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Произошла неизвестная ошибка';
}
