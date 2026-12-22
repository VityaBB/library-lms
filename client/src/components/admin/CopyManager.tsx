import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { isApiError } from '../../api/http';
import * as copiesApi from '../../api/copies.api';
import { queryKeys } from '../../api/queryKeys';
import { formatDate, getErrorMessage } from '../../lib/format';
import type { Copy, CopyCondition, CopyStatus } from '../../types/api';
import styles from '../../pages/admin/AdminPages.module.css';
import { Badge, type BadgeTone } from '../ui/Badge';
import { Button } from '../ui/Button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ErrorState } from '../ui/ErrorState';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { Spinner } from '../ui/Spinner';
import { useToast } from '../ui/toastContext';

const CONDITION_LABELS: Record<CopyCondition, string> = {
  new: 'Новое',
  good: 'Хорошее',
  fair: 'Удовлетворительное',
  poor: 'Плохое',
};

const STATUS_META: Record<CopyStatus, { label: string; tone: BadgeTone }> = {
  available: { label: 'Доступен', tone: 'success' },
  loaned: { label: 'Выдан', tone: 'info' },
  written_off: { label: 'Списан', tone: 'neutral' },
};

export interface CopyManagerProps {
  bookId: string;
}

export function CopyManager({ bookId }: CopyManagerProps) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [inventoryNumber, setInventoryNumber] = useState('');
  const [condition, setCondition] = useState<CopyCondition>('good');
  const [inventoryError, setInventoryError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Copy | null>(null);

  const copiesQuery = useQuery({
    queryKey: queryKeys.copies(bookId),
    queryFn: () => copiesApi.listBookCopies(bookId),
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['copies', bookId] });
    void queryClient.invalidateQueries({ queryKey: ['books'] });
    void queryClient.invalidateQueries({ queryKey: ['book', bookId] });
  };

  const createMutation = useMutation({
    mutationFn: () =>
      copiesApi.createBookCopy(bookId, {
        inventoryNumber: inventoryNumber.trim(),
        condition,
      }),
    onSuccess: () => {
      showToast('Экземпляр добавлен', 'success');
      setInventoryNumber('');
      setCondition('good');
      setInventoryError(null);
      setFormError(null);
      invalidate();
    },
    onError: (error) => {
      if (isApiError(error) && error.code === 'INVENTORY_NUMBER_EXISTS') {
        setInventoryError('Экземпляр с таким инвентарным номером уже существует');
        return;
      }
      setFormError(getErrorMessage(error));
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'available' | 'written_off' }) =>
      copiesApi.updateCopy(id, { status }),
    onSuccess: (_copy, variables) => {
      showToast(
        variables.status === 'written_off' ? 'Экземпляр списан' : 'Экземпляр возвращён в оборот',
        'success',
      );
      invalidate();
    },
    onError: (error) => {
      showToast(getErrorMessage(error), 'error');
      if (isApiError(error) && error.status === 409) {
        invalidate();
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => copiesApi.deleteCopy(id),
    onSuccess: () => {
      showToast('Экземпляр удалён', 'success');
      setDeleteTarget(null);
      invalidate();
    },
    onError: (error) => {
      showToast(getErrorMessage(error), 'error');
      setDeleteTarget(null);
      invalidate();
    },
  });

  const handleAddCopy = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setInventoryError(null);
    setFormError(null);
    if (!inventoryNumber.trim()) {
      setInventoryError('Введите инвентарный номер');
      return;
    }
    if (inventoryNumber.trim().length > 50) {
      setInventoryError('Инвентарный номер слишком длинный');
      return;
    }
    createMutation.mutate();
  };

  const copies = copiesQuery.data ?? [];

  return (
    <section aria-labelledby="copy-manager-title">
      <div className={styles.sectionHeader}>
        <h2 id="copy-manager-title" className={styles.sectionTitle}>
          Экземпляры книги
        </h2>
        <span className={styles.muted}>Всего: {copies.length}</span>
      </div>

      <div className={styles.card} style={{ marginTop: 'var(--space-3)' }}>
        <form className={styles.modalForm} noValidate onSubmit={handleAddCopy}>
          <div className={styles.formGrid}>
            <Input
              label="Инвентарный номер"
              value={inventoryNumber}
              placeholder="Например, INV-000123"
              error={inventoryError ?? undefined}
              onChange={(event) => setInventoryNumber(event.target.value)}
            />
            <Select
              label="Состояние"
              value={condition}
              onChange={(event) => setCondition(event.target.value as CopyCondition)}
            >
              <option value="new">Новое</option>
              <option value="good">Хорошее</option>
              <option value="fair">Удовлетворительное</option>
              <option value="poor">Плохое</option>
            </Select>
          </div>
          {formError ? (
            <p className={styles.modalError} role="alert">
              {formError}
            </p>
          ) : null}
          <div className={styles.modalActions}>
            <Button type="submit" loading={createMutation.isPending}>
              Добавить экземпляр
            </Button>
          </div>
        </form>
      </div>

      <div style={{ marginTop: 'var(--space-3)' }}>
        {copiesQuery.isPending ? (
          <div className={styles.loader}>
            <Spinner label="Загрузка экземпляров" />
          </div>
        ) : copiesQuery.isError ? (
          <ErrorState
            message={getErrorMessage(copiesQuery.error)}
            onRetry={() => {
              void copiesQuery.refetch();
            }}
          />
        ) : copies.length === 0 ? (
          <p className={styles.muted}>
            Экземпляров пока нет. Добавьте первый экземпляр, чтобы книгу можно было выдать.
          </p>
        ) : (
          <ul className={styles.listPlain}>
            {copies.map((copy) => {
              const statusMeta = STATUS_META[copy.status];
              const isUpdating =
                statusMutation.isPending && statusMutation.variables?.id === copy.id;
              return (
                <li key={copy.id} className={styles.copyRow}>
                  <div>
                    <div className={styles.copyInfo}>
                      <strong>{copy.inventoryNumber}</strong>
                      <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                      <span className={styles.muted}>
                        {CONDITION_LABELS[copy.condition]} · добавлен {formatDate(copy.createdAt)}
                      </span>
                    </div>
                  </div>
                  <div className={styles.cellActions}>
                    {copy.status === 'available' ? (
                      <Button
                        variant="secondary"
                        loading={isUpdating}
                        aria-label={`Списать экземпляр ${copy.inventoryNumber}`}
                        onClick={() =>
                          statusMutation.mutate({ id: copy.id, status: 'written_off' })
                        }
                      >
                        Списать
                      </Button>
                    ) : null}
                    {copy.status === 'written_off' ? (
                      <Button
                        variant="secondary"
                        loading={isUpdating}
                        aria-label={`Вернуть в оборот экземпляр ${copy.inventoryNumber}`}
                        onClick={() => statusMutation.mutate({ id: copy.id, status: 'available' })}
                      >
                        Вернуть в оборот
                      </Button>
                    ) : null}
                    {copy.status === 'loaned' ? (
                      <span className={styles.muted}>Выдан — операции со статусом недоступны</span>
                    ) : null}
                    <Button
                      variant="ghost"
                      disabled={copy.status === 'loaned'}
                      aria-label={`Удалить экземпляр ${copy.inventoryNumber}`}
                      onClick={() => setDeleteTarget(copy)}
                    >
                      Удалить
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Удалить экземпляр?"
        message={
          deleteTarget
            ? `Экземпляр «${deleteTarget.inventoryNumber}» будет удалён. Если по нему есть история выдач, удаление будет отклонено.`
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
