import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { isApiError } from '../api/http';

/** Раскладывает details ошибки VALIDATION_ERROR по известным полям формы. */
export function applyApiFieldErrors<T extends FieldValues>(
  error: unknown,
  fields: readonly Path<T>[],
  setError: UseFormSetError<T>,
): boolean {
  if (!isApiError(error) || error.code !== 'VALIDATION_ERROR') {
    return false;
  }

  const knownFields = new Set<string>(fields.map(String));
  let handled = false;

  for (const issue of error.details) {
    if (knownFields.has(issue.path)) {
      setError(issue.path as Path<T>, { type: 'server', message: issue.message });
      handled = true;
    }
  }

  return handled;
}
