import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import * as authorsApi from '../../api/authors.api';
import { isApiError } from '../../api/http';
import { queryKeys } from '../../api/queryKeys';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../components/ui/DataTable';
import { ErrorState } from '../../components/ui/ErrorState';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Pagination } from '../../components/ui/Pagination';
import { Spinner } from '../../components/ui/Spinner';
import { Textarea } from '../../components/ui/Textarea';
import { useToast } from '../../components/ui/toastContext';
import { useDebounce } from '../../hooks/useDebounce';
import { applyApiFieldErrors } from '../../lib/formErrors';
import { getErrorMessage } from '../../lib/format';
import { authorFormSchema, type AuthorFormValues } from '../../lib/validators';
import type { Author, AuthorInput } from '../../types/api';
import styles from './AdminPages.module.css';

const PAGE_SIZE = 20;
const AUTHOR_FIELDS = ['firstName', 'lastName', 'bio', 'birthYear'] as const;

function toAuthorInput(values: AuthorFormValues): AuthorInput {
  return {
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
    bio: values.bio.trim() ? values.bio.trim() : null,
    birthYear: values.birthYear.trim() ? Number(values.birthYear.trim()) : null,
  };
}

interface AuthorFormModalProps {
  author: Author | null;
  onClose: () => void;
  onSaved: () => void;
}

function AuthorFormModal({ author, onClose, onSaved }: AuthorFormModalProps) {
  const { showToast } = useToast();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<AuthorFormValues>({
    resolver: zodResolver(authorFormSchema),
    defaultValues: {
      firstName: author?.firstName ?? '',
      lastName: author?.lastName ?? '',
      bio: author?.bio ?? '',
      birthYear: author?.birthYear != null ? String(author.birthYear) : '',
    },
  });

  const onSubmit = async (values: AuthorFormValues) => {
    setFormError(null);
    try {
      const payload = toAuthorInput(values);
      if (author) {
        await authorsApi.updateAuthor(author.id, payload);
        showToast('Автор обновлён', 'success');
      } else {
        await authorsApi.createAuthor(payload);
        showToast('Автор добавлен', 'success');
      }
      onSaved();
    } catch (error) {
      if (applyApiFieldErrors(error, AUTHOR_FIELDS, setError)) {
        return;
      }
      setFormError(getErrorMessage(error));
    }
  };

  return (
    <Modal open title={author ? 'Редактировать автора' : 'Новый автор'} onClose={onClose} size="md">
      <form
        className={styles.modalForm}
        noValidate
        onSubmit={(event) => {
          void handleSubmit(onSubmit)(event);
        }}
      >
        <Input label="Имя" error={errors.firstName?.message} {...register('firstName')} />
        <Input label="Фамилия" error={errors.lastName?.message} {...register('lastName')} />
        <Input
          label="Год рождения"
          inputMode="numeric"
          placeholder="Например, 1828"
          error={errors.birthYear?.message}
          {...register('birthYear')}
        />
        <Textarea label="Биография" rows={3} error={errors.bio?.message} {...register('bio')} />
        {formError ? (
          <p className={styles.modalError} role="alert">
            {formError}
          </p>
        ) : null}
        <div className={styles.modalActions}>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Отмена
          </Button>
          <Button type="submit" loading={isSubmitting}>
            Сохранить
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function AdminAuthorsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [modalState, setModalState] = useState<{ author: Author | null } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Author | null>(null);
  const debouncedSearch = useDebounce(searchInput, 350);

  const filters = {
    q: debouncedSearch.trim() || undefined,
    page,
    limit: PAGE_SIZE,
    sort: 'lastName' as const,
    order: 'asc' as const,
  };

  const authorsQuery = useQuery({
    queryKey: queryKeys.authors(filters),
    queryFn: () => authorsApi.listAuthors(filters),
    placeholderData: keepPreviousData,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => authorsApi.deleteAuthor(id),
    onSuccess: () => {
      showToast('Автор удалён', 'success');
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['authors'] });
    },
    onError: (error) => {
      showToast(getErrorMessage(error), 'error');
      setDeleteTarget(null);
      if (isApiError(error) && error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: ['authors'] });
      }
    },
  });

  const columns: Array<DataTableColumn<Author>> = [
    {
      key: 'name',
      header: 'Автор',
      render: (author) => (
        <div>
          <strong>
            {author.lastName} {author.firstName}
          </strong>
          {author.bio ? <div className={styles.muted}>{author.bio}</div> : null}
        </div>
      ),
    },
    {
      key: 'birthYear',
      header: 'Год рождения',
      render: (author) => author.birthYear ?? '—',
    },
    {
      key: 'actions',
      header: 'Действия',
      render: (author) => (
        <div className={styles.cellActions}>
          <Button
            variant="secondary"
            aria-label={`Редактировать автора ${author.lastName} ${author.firstName}`}
            onClick={() => setModalState({ author })}
          >
            Изменить
          </Button>
          <Button
            variant="ghost"
            aria-label={`Удалить автора ${author.lastName} ${author.firstName}`}
            onClick={() => setDeleteTarget(author)}
          >
            Удалить
          </Button>
        </div>
      ),
    },
  ];

  const authors = authorsQuery.data?.data ?? [];
  const meta = authorsQuery.data?.meta;

  return (
    <section className={styles.page} aria-labelledby="admin-authors-title">
      <header className={styles.header}>
        <div className={styles.headerText}>
          <p className={styles.eyebrow}>Администрирование</p>
          <h1 id="admin-authors-title" className={styles.title}>
            Авторы
          </h1>
          <p className={styles.lead}>
            Ведите список авторов: поиск, добавление, редактирование и удаление.
          </p>
        </div>
        <div className={styles.headerActions}>
          <Button onClick={() => setModalState({ author: null })}>Добавить автора</Button>
        </div>
      </header>

      <div className={styles.toolbar}>
        <div className={styles.searchField}>
          <Input
            label="Поиск авторов"
            type="search"
            placeholder="Фамилия, имя или полное имя"
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      {authorsQuery.isPending ? (
        <div className={styles.loader}>
          <Spinner label="Загрузка авторов" />
        </div>
      ) : authorsQuery.isError ? (
        <ErrorState
          message={getErrorMessage(authorsQuery.error)}
          onRetry={() => {
            void authorsQuery.refetch();
          }}
        />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={authors}
            getRowKey={(author) => author.id}
            emptyMessage="Авторы не найдены"
          />
          {meta ? (
            <Pagination page={meta.page} totalPages={meta.totalPages} onChange={setPage} />
          ) : null}
        </>
      )}

      {modalState ? (
        <AuthorFormModal
          author={modalState.author}
          onClose={() => setModalState(null)}
          onSaved={() => {
            setModalState(null);
            void queryClient.invalidateQueries({ queryKey: ['authors'] });
          }}
        />
      ) : null}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Удалить автора?"
        message={
          deleteTarget
            ? `Автор «${deleteTarget.lastName} ${deleteTarget.firstName}» будет удалён. Если он связан с книгами, удаление будет отклонено.`
            : ''
        }
        confirmLabel="Удалить"
        tone="danger"
        loading={deleteMutation.isPending}
        onCancel={() => {
          if (!deleteMutation.isPending) {
            setDeleteTarget(null);
          }
        }}
        onConfirm={() => {
          if (deleteTarget) {
            deleteMutation.mutate(deleteTarget.id);
          }
        }}
      />
    </section>
  );
}
