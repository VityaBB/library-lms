import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import * as genresApi from '../../api/genres.api';
import { queryKeys } from '../../api/queryKeys';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../components/ui/DataTable';
import { ErrorState } from '../../components/ui/ErrorState';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { Spinner } from '../../components/ui/Spinner';
import { useToast } from '../../components/ui/toastContext';
import { applyApiFieldErrors } from '../../lib/formErrors';
import { getErrorMessage } from '../../lib/format';
import { genreFormSchema, type GenreFormValues } from '../../lib/validators';
import type { Genre } from '../../types/api';
import styles from './AdminPages.module.css';

interface GenreFormModalProps {
  genre: Genre | null;
  onClose: () => void;
  onSaved: () => void;
}

function GenreFormModal({ genre, onClose, onSaved }: GenreFormModalProps) {
  const { showToast } = useToast();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<GenreFormValues>({
    resolver: zodResolver(genreFormSchema),
    defaultValues: { name: genre?.name ?? '' },
  });

  const onSubmit = async (values: GenreFormValues) => {
    setFormError(null);
    try {
      if (genre) {
        await genresApi.updateGenre(genre.id, { name: values.name.trim() });
        showToast('Жанр обновлён', 'success');
      } else {
        await genresApi.createGenre({ name: values.name.trim() });
        showToast('Жанр добавлен', 'success');
      }
      onSaved();
    } catch (error) {
      if (applyApiFieldErrors(error, ['name'], setError)) {
        return;
      }
      setFormError(getErrorMessage(error));
    }
  };

  return (
    <Modal open title={genre ? 'Редактировать жанр' : 'Новый жанр'} onClose={onClose} size="sm">
      <form
        className={styles.modalForm}
        noValidate
        onSubmit={(event) => {
          void handleSubmit(onSubmit)(event);
        }}
      >
        <Input label="Название жанра" error={errors.name?.message} {...register('name')} />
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

export function AdminGenresPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [modalState, setModalState] = useState<{ genre: Genre | null } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Genre | null>(null);

  const genresQuery = useQuery({
    queryKey: queryKeys.genres,
    queryFn: genresApi.listGenres,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => genresApi.deleteGenre(id),
    onSuccess: () => {
      showToast('Жанр удалён', 'success');
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.genres });
    },
    onError: (error) => {
      showToast(getErrorMessage(error), 'error');
      setDeleteTarget(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.genres });
    },
  });

  const columns: Array<DataTableColumn<Genre>> = [
    {
      key: 'name',
      header: 'Название',
      render: (genre) => <strong>{genre.name}</strong>,
    },
    {
      key: 'actions',
      header: 'Действия',
      render: (genre) => (
        <div className={styles.cellActions}>
          <Button
            variant="secondary"
            aria-label={`Редактировать жанр ${genre.name}`}
            onClick={() => setModalState({ genre })}
          >
            Изменить
          </Button>
          <Button
            variant="ghost"
            aria-label={`Удалить жанр ${genre.name}`}
            onClick={() => setDeleteTarget(genre)}
          >
            Удалить
          </Button>
        </div>
      ),
    },
  ];

  return (
    <section className={styles.page} aria-labelledby="admin-genres-title">
      <header className={styles.header}>
        <div className={styles.headerText}>
          <p className={styles.eyebrow}>Администрирование</p>
          <h1 id="admin-genres-title" className={styles.title}>
            Жанры
          </h1>
          <p className={styles.lead}>
            Названия жанров уникальны без учёта регистра. Жанр, используемый книгами, удалить
            нельзя.
          </p>
        </div>
        <div className={styles.headerActions}>
          <Button onClick={() => setModalState({ genre: null })}>Добавить жанр</Button>
        </div>
      </header>

      {genresQuery.isPending ? (
        <div className={styles.loader}>
          <Spinner label="Загрузка жанров" />
        </div>
      ) : genresQuery.isError ? (
        <ErrorState
          message={getErrorMessage(genresQuery.error)}
          onRetry={() => {
            void genresQuery.refetch();
          }}
        />
      ) : (
        <DataTable
          columns={columns}
          rows={genresQuery.data ?? []}
          getRowKey={(genre) => genre.id}
          emptyMessage="Жанров пока нет"
        />
      )}

      {modalState ? (
        <GenreFormModal
          genre={modalState.genre}
          onClose={() => setModalState(null)}
          onSaved={() => {
            setModalState(null);
            void queryClient.invalidateQueries({ queryKey: queryKeys.genres });
          }}
        />
      ) : null}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Удалить жанр?"
        message={
          deleteTarget
            ? `Жанр «${deleteTarget.name}» будет удалён. Если он используется книгами, удаление будет отклонено.`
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
