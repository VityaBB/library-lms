import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useNavigate, useParams } from 'react-router-dom';
import * as authorsApi from '../../api/authors.api';
import * as booksApi from '../../api/books.api';
import * as genresApi from '../../api/genres.api';
import { isApiError } from '../../api/http';
import { queryKeys } from '../../api/queryKeys';
import { AuthorMultiSelect } from '../../components/admin/AuthorMultiSelect';
import { CopyManager } from '../../components/admin/CopyManager';
import { Button } from '../../components/ui/Button';
import { ErrorState } from '../../components/ui/ErrorState';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Spinner } from '../../components/ui/Spinner';
import { Textarea } from '../../components/ui/Textarea';
import { useToast } from '../../components/ui/toastContext';
import { applyApiFieldErrors } from '../../lib/formErrors';
import { getErrorMessage } from '../../lib/format';
import { bookFormSchema, type BookFormValues } from '../../lib/validators';
import type { Author, Book, BookInput, Genre } from '../../types/api';
import styles from './AdminPages.module.css';

const BOOK_FIELDS = [
  'title',
  'isbn',
  'description',
  'publicationYear',
  'publisher',
  'genreId',
  'coverUrl',
  'authorIds',
] as const;

interface BookFormProps {
  book: Book | null;
  authors: Author[];
  genres: Genre[];
}

function BookForm({ book, authors, genres }: BookFormProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<BookFormValues>({
    resolver: zodResolver(bookFormSchema),
    defaultValues: {
      title: book?.title ?? '',
      isbn: book?.isbn ?? '',
      description: book?.description ?? '',
      publicationYear: book?.publicationYear != null ? String(book.publicationYear) : '',
      publisher: book?.publisher ?? '',
      genreId: book?.genre?.id ?? '',
      coverUrl: book?.coverUrl ?? '',
      authorIds: book?.authors.map((author) => author.id) ?? [],
    },
  });

  const onSubmit = async (values: BookFormValues) => {
    setFormError(null);
    try {
      const payload: BookInput = {
        title: values.title.trim(),
        isbn: values.isbn.trim() ? values.isbn.trim() : null,
        description: values.description.trim() ? values.description.trim() : null,
        publicationYear: values.publicationYear.trim()
          ? Number(values.publicationYear.trim())
          : null,
        publisher: values.publisher.trim() ? values.publisher.trim() : null,
        genreId: values.genreId ? values.genreId : null,
        coverUrl: values.coverUrl.trim() ? values.coverUrl.trim() : null,
        authorIds: values.authorIds,
      };

      if (book) {
        await booksApi.updateBook(book.id, payload);
        showToast('Книга обновлена', 'success');
        void queryClient.invalidateQueries({ queryKey: ['books'] });
        void queryClient.invalidateQueries({ queryKey: queryKeys.book(book.id) });
        void queryClient.invalidateQueries({ queryKey: ['copies', book.id] });
      } else {
        const created = await booksApi.createBook(payload);
        showToast('Книга создана. Теперь добавьте экземпляры.', 'success');
        void queryClient.invalidateQueries({ queryKey: ['books'] });
        navigate(`/admin/books/${created.id}/edit`, { replace: true });
      }
    } catch (error) {
      if (isApiError(error) && error.code === 'BOOK_ISBN_EXISTS') {
        setError('isbn', { message: 'Книга с таким ISBN уже существует' });
        return;
      }
      if (applyApiFieldErrors(error, BOOK_FIELDS, setError)) {
        return;
      }
      setFormError(getErrorMessage(error));
    }
  };

  return (
    <form
      className={styles.modalForm}
      noValidate
      onSubmit={(event) => {
        void handleSubmit(onSubmit)(event);
      }}
    >
      <div className={styles.card}>
        <div className={styles.formGrid}>
          <Input label="Название *" error={errors.title?.message} {...register('title')} />
          <Input
            label="ISBN"
            placeholder="Например, 978-5-17-118462-7"
            hint="ISBN-10 или ISBN-13; дефисы и пробелы допускаются"
            error={errors.isbn?.message}
            {...register('isbn')}
          />
          <Input
            label="Год публикации"
            inputMode="numeric"
            placeholder="Например, 1869"
            error={errors.publicationYear?.message}
            {...register('publicationYear')}
          />
          <Input
            label="Издательство"
            error={errors.publisher?.message}
            {...register('publisher')}
          />
          <Select label="Жанр" error={errors.genreId?.message} {...register('genreId')}>
            <option value="">Без жанра</option>
            {genres.map((genre) => (
              <option key={genre.id} value={genre.id}>
                {genre.name}
              </option>
            ))}
          </Select>
          <Input
            label="URL обложки"
            placeholder="https://example.org/cover.jpg"
            error={errors.coverUrl?.message}
            {...register('coverUrl')}
          />
        </div>

        <div style={{ marginTop: 'var(--space-4)' }}>
          <Controller
            control={control}
            name="authorIds"
            render={({ field, fieldState }) => (
              <AuthorMultiSelect
                authors={authors}
                value={field.value}
                onChange={field.onChange}
                error={fieldState.error?.message}
              />
            )}
          />

          <div style={{ marginTop: 'var(--space-4)' }}>
            <Textarea
              label="Описание"
              rows={4}
              error={errors.description?.message}
              {...register('description')}
            />
          </div>
        </div>

        {formError ? (
          <p className={styles.modalError} role="alert" style={{ marginTop: 'var(--space-4)' }}>
            {formError}
          </p>
        ) : null}

        <div className={styles.modalActions} style={{ marginTop: 'var(--space-4)' }}>
          <Button
            variant="secondary"
            onClick={() => navigate('/admin/books')}
            disabled={isSubmitting}
          >
            {book ? 'К списку книг' : 'Отмена'}
          </Button>
          <Button type="submit" loading={isSubmitting}>
            {book ? 'Сохранить изменения' : 'Создать книгу'}
          </Button>
        </div>
      </div>
    </form>
  );
}

export function BookFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);

  const authorsQuery = useQuery({
    queryKey: queryKeys.authors({ limit: 100, sort: 'lastName', order: 'asc' }),
    queryFn: () => authorsApi.listAuthors({ limit: 100, sort: 'lastName', order: 'asc' }),
    staleTime: 5 * 60 * 1000,
  });

  const genresQuery = useQuery({
    queryKey: queryKeys.genres,
    queryFn: genresApi.listGenres,
    staleTime: 5 * 60 * 1000,
  });

  const bookQuery = useQuery({
    queryKey: queryKeys.book(id ?? ''),
    queryFn: () => booksApi.getBook(id ?? ''),
    enabled: isEdit,
  });

  const isPending =
    authorsQuery.isPending || genresQuery.isPending || (isEdit && bookQuery.isPending);
  const error = authorsQuery.error ?? genresQuery.error ?? (isEdit ? bookQuery.error : null);

  return (
    <section className={styles.page} aria-labelledby="book-form-title">
      <header className={styles.header}>
        <div className={styles.headerText}>
          <p className={styles.eyebrow}>Администрирование · Книги</p>
          <h1 id="book-form-title" className={styles.title}>
            {isEdit ? 'Редактирование книги' : 'Новая книга'}
          </h1>
          <p className={styles.lead}>
            {isEdit
              ? 'Обновите карточку книги и управляйте её экземплярами.'
              : 'Заполните карточку книги. После создания вы сможете добавить экземпляры.'}
          </p>
        </div>
      </header>

      {isPending ? (
        <div className={styles.loader}>
          <Spinner label="Загрузка формы" />
        </div>
      ) : error ? (
        <ErrorState
          message={getErrorMessage(error)}
          onRetry={() => {
            void authorsQuery.refetch();
            void genresQuery.refetch();
            if (isEdit) {
              void bookQuery.refetch();
            }
          }}
        />
      ) : (
        <>
          <BookForm
            key={id ?? 'new'}
            book={isEdit ? (bookQuery.data ?? null) : null}
            authors={authorsQuery.data?.data ?? []}
            genres={genresQuery.data ?? []}
          />
          {isEdit && id ? <CopyManager bookId={id} /> : null}
        </>
      )}
    </section>
  );
}
