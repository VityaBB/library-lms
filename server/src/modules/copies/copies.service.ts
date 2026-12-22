import { pool, withTransaction } from '../../db/pool.js';
import { AppError } from '../../shared/AppError.js';
import type { CopyDto } from '../../shared/dto.js';
import * as booksRepository from '../books/books.repository.js';
import type { CopyInput, CopyUpdateInput } from './copies.schemas.js';
import * as copiesRepository from './copies.repository.js';

export async function listBookCopies(bookId: string): Promise<CopyDto[]> {
  const exists = await booksRepository.bookExists(pool, bookId);
  if (!exists) {
    throw new AppError('NOT_FOUND', 404, 'Книга не найдена');
  }

  const rows = await copiesRepository.listCopiesByBook(pool, bookId);
  return rows.map(copiesRepository.mapCopyRow);
}

export async function createCopy(bookId: string, input: CopyInput): Promise<CopyDto> {
  const exists = await booksRepository.bookExists(pool, bookId);
  if (!exists) {
    throw new AppError('NOT_FOUND', 404, 'Книга не найдена');
  }

  const row = await copiesRepository.insertCopy(pool, {
    bookId,
    inventoryNumber: input.inventoryNumber,
    condition: input.condition,
  });
  return copiesRepository.mapCopyRow(row);
}

export async function updateCopy(id: string, input: CopyUpdateInput): Promise<CopyDto> {
  return withTransaction(async (client) => {
    const copy = await copiesRepository.findCopyByIdForUpdate(client, id);
    if (!copy) {
      throw new AppError('NOT_FOUND', 404, 'Экземпляр не найден');
    }

    if (input.status !== undefined && copy.status === 'loaned') {
      throw new AppError('COPY_IS_LOANED', 409, 'Нельзя изменить статус выданного экземпляра');
    }

    const updated = await copiesRepository.updateCopyRow(client, id, {
      inventoryNumber: input.inventoryNumber,
      condition: input.condition,
      status: input.status,
    });
    if (!updated) {
      throw new AppError('NOT_FOUND', 404, 'Экземпляр не найден');
    }
    return copiesRepository.mapCopyRow(updated);
  });
}

export async function deleteCopy(id: string): Promise<void> {
  await withTransaction(async (client) => {
    const copy = await copiesRepository.findCopyByIdForUpdate(client, id);
    if (!copy) {
      throw new AppError('NOT_FOUND', 404, 'Экземпляр не найден');
    }

    if (copy.status === 'loaned') {
      throw new AppError('COPY_IS_LOANED', 409, 'Нельзя удалить выданный экземпляр');
    }

    if (await copiesRepository.copyHasLoans(client, id)) {
      throw new AppError('COPY_HAS_LOANS', 409, 'Нельзя удалить экземпляр с историей выдач');
    }

    await copiesRepository.deleteCopyById(client, id);
  });
}
