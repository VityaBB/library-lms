import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import * as booksApi from '../../api/books.api';
import * as copiesApi from '../../api/copies.api';
import { isApiError } from '../../api/http';
import * as loansApi from '../../api/loans.api';
import { queryKeys } from '../../api/queryKeys';
import * as usersApi from '../../api/users.api';
import { useDebounce } from '../../hooks/useDebounce';
import { formatAuthors, getErrorMessage } from '../../lib/format';
import type { Book, CopyCondition, User } from '../../types/api';
import styles from '../../pages/admin/AdminPages.module.css';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { Spinner } from '../ui/Spinner';
import { useToast } from '../ui/toastContext';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 60;
const DEFAULT_DAYS = 14;

const CONDITION_LABELS: Record<CopyCondition, string> = {
  new: 'Новое',
  good: 'Хорошее',
  fair: 'Удовлетворительное',
  poor: 'Плохое',
};

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface IssueLoanFormProps {
  onClose: () => void;
  onIssued: () => void;
}

export function IssueLoanForm({ onClose, onIssued }: IssueLoanFormProps) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [readerSearch, setReaderSearch] = useState('');
  const [selectedReader, setSelectedReader] = useState<User | null>(null);
  const [bookSearch, setBookSearch] = useState('');
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [selectedCopyId, setSelectedCopyId] = useState('');
  const [dueDate, setDueDate] = useState(() =>
    toDateInputValue(new Date(Date.now() + DEFAULT_DAYS * DAY_MS)),
  );
  const [formError, setFormError] = useState<string | null>(null);

  const [minDueDate] = useState(() => toDateInputValue(new Date(Date.now() + DAY_MS)));
  const debouncedReaderSearch = useDebounce(readerSearch, 300);
  const debouncedBookSearch = useDebounce(bookSearch, 300);

  const readerFilters = {
    q: debouncedReaderSearch.trim() || undefined,
    role: 'reader' as const,
    isActive: true,
    limit: 10,
    sort: 'fullName' as const,
    order: 'asc' as const,
  };

  const readersQuery = useQuery({
    queryKey: queryKeys.users(readerFilters),
    queryFn: () => usersApi.listUsers(readerFilters),
    enabled: selectedReader === null,
  });

  const bookFilters = {
    q: debouncedBookSearch.trim() || undefined,
    limit: 10,
    sort: 'title' as const,
    order: 'asc' as const,
  };

  const booksQuery = useQuery({
    queryKey: queryKeys.books(bookFilters),
    queryFn: () => booksApi.listBooks(bookFilters),
    enabled: selectedBook === null,
  });

  const copiesQuery = useQuery({
    queryKey: queryKeys.copies(selectedBook?.id ?? ''),
    queryFn: () => copiesApi.listBookCopies(selectedBook?.id ?? ''),
    enabled: selectedBook !== null,
  });

  const issueMutation = useMutation({
    mutationFn: (input: { copyId: string; readerId: string; dueAt: string }) =>
      loansApi.issueLoan(input),
  });

  const availableCopies = (copiesQuery.data ?? []).filter((copy) => copy.status === 'available');

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    if (!selectedReader) {
      setFormError('Выберите читателя');
      return;
    }
    if (!selectedBook) {
      setFormError('Выберите книгу');
      return;
    }
    if (!selectedCopyId) {
      setFormError('Выберите доступный экземпляр');
      return;
    }

    const parsedDue = new Date(`${dueDate}T23:59:59`);
    if (
      !dueDate ||
      Number.isNaN(parsedDue.getTime()) ||
      parsedDue.getTime() <= Date.now() ||
      parsedDue.getTime() > Date.now() + MAX_DAYS * DAY_MS
    ) {
      setFormError('Срок возврата должен быть в будущем и не позднее 60 дней от текущего момента');
      return;
    }

    try {
      await issueMutation.mutateAsync({
        copyId: selectedCopyId,
        readerId: selectedReader.id,
        dueAt: parsedDue.toISOString(),
      });
      showToast(
        `Книга «${selectedBook.title}» выдана читателю ${selectedReader.fullName}`,
        'success',
      );
      onIssued();
    } catch (error) {
      setFormError(getErrorMessage(error));
      if (isApiError(error) && error.status === 409 && selectedBook) {
        void queryClient.invalidateQueries({ queryKey: ['copies', selectedBook.id] });
        void queryClient.invalidateQueries({ queryKey: ['books'] });
      }
    }
  };

  return (
    <Modal open title="Оформить выдачу" onClose={onClose} size="lg">
      <form className={styles.modalForm} noValidate onSubmit={(event) => void handleSubmit(event)}>
        <div className={styles.fieldGroup}>
          <Input
            label="Читатель"
            type="search"
            placeholder="Поиск по ФИО или email"
            value={readerSearch}
            onChange={(event) => setReaderSearch(event.target.value)}
          />
          {selectedReader ? (
            <div className={styles.selectedBox}>
              <div>
                <strong>{selectedReader.fullName}</strong>
                <div className={styles.resultMeta}>{selectedReader.email}</div>
              </div>
              <Button
                variant="secondary"
                onClick={() => {
                  setSelectedReader(null);
                  setReaderSearch('');
                }}
              >
                Выбрать другого
              </Button>
            </div>
          ) : readersQuery.isPending ? (
            <Spinner label="Поиск читателей" />
          ) : readersQuery.isError ? (
            <p className={styles.errorText} role="alert">
              {getErrorMessage(readersQuery.error)}
            </p>
          ) : (readersQuery.data?.data.length ?? 0) === 0 ? (
            <p className={styles.muted}>Активные читатели не найдены.</p>
          ) : (
            <ul className={styles.resultsList} aria-label="Найденные читатели">
              {(readersQuery.data?.data ?? []).map((reader) => (
                <li key={reader.id}>
                  <button
                    type="button"
                    className={styles.resultButton}
                    onClick={() => {
                      setSelectedReader(reader);
                      setReaderSearch('');
                      setFormError(null);
                    }}
                  >
                    <span className={styles.resultTitle}>{reader.fullName}</span>
                    <span className={styles.resultMeta}>{reader.email}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className={styles.fieldGroup}>
          <Input
            label="Книга"
            type="search"
            placeholder="Название, автор или ISBN"
            value={bookSearch}
            onChange={(event) => setBookSearch(event.target.value)}
          />
          {selectedBook ? (
            <div className={styles.selectedBox}>
              <div>
                <strong>{selectedBook.title}</strong>
                <div className={styles.resultMeta}>
                  Доступно экземпляров: {selectedBook.availableCopies} из {selectedBook.totalCopies}
                </div>
              </div>
              <Button
                variant="secondary"
                onClick={() => {
                  setSelectedBook(null);
                  setSelectedCopyId('');
                  setBookSearch('');
                }}
              >
                Выбрать другую
              </Button>
            </div>
          ) : booksQuery.isPending ? (
            <Spinner label="Поиск книг" />
          ) : booksQuery.isError ? (
            <p className={styles.errorText} role="alert">
              {getErrorMessage(booksQuery.error)}
            </p>
          ) : (booksQuery.data?.data.length ?? 0) === 0 ? (
            <p className={styles.muted}>Книги не найдены.</p>
          ) : (
            <ul className={styles.resultsList} aria-label="Найденные книги">
              {(booksQuery.data?.data ?? []).map((book) => (
                <li key={book.id}>
                  <button
                    type="button"
                    className={styles.resultButton}
                    onClick={() => {
                      setSelectedBook(book);
                      setSelectedCopyId('');
                      setBookSearch('');
                      setFormError(null);
                    }}
                  >
                    <span className={styles.resultTitle}>{book.title}</span>
                    <span className={styles.resultMeta}>
                      {book.authors.length > 0 ? formatAuthors(book.authors) : 'Автор не указан'} ·
                      доступно: {book.availableCopies} из {book.totalCopies}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {selectedBook ? (
          copiesQuery.isPending ? (
            <Spinner label="Загрузка экземпляров" />
          ) : copiesQuery.isError ? (
            <p className={styles.errorText} role="alert">
              {getErrorMessage(copiesQuery.error)}
            </p>
          ) : availableCopies.length === 0 ? (
            <p className={styles.errorText} role="alert">
              Нет доступных экземпляров для выдачи. Выберите другую книгу или верните экземпляр.
            </p>
          ) : (
            <Select
              label="Экземпляр"
              value={selectedCopyId}
              onChange={(event) => setSelectedCopyId(event.target.value)}
            >
              <option value="">Выберите экземпляр</option>
              {availableCopies.map((copy) => (
                <option key={copy.id} value={copy.id}>
                  {copy.inventoryNumber} · {CONDITION_LABELS[copy.condition]}
                </option>
              ))}
            </Select>
          )
        ) : null}

        <Input
          label="Срок возврата"
          type="date"
          min={minDueDate}
          hint="По умолчанию +14 дней; допустимо не позднее 60 дней от текущего момента"
          value={dueDate}
          onChange={(event) => setDueDate(event.target.value)}
        />

        {formError ? (
          <p className={styles.modalError} role="alert">
            {formError}
          </p>
        ) : null}

        <div className={styles.modalActions}>
          <Button variant="secondary" onClick={onClose} disabled={issueMutation.isPending}>
            Отмена
          </Button>
          <Button type="submit" loading={issueMutation.isPending}>
            Выдать
          </Button>
        </div>
      </form>
    </Modal>
  );
}
