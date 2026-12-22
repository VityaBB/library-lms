import type { ReactNode } from 'react';
import { Button } from './Button';
import styles from './ErrorState.module.css';

export interface ErrorStateProps {
  message: string;
  title?: string;
  onRetry?: () => void;
  action?: ReactNode;
}

export function ErrorState({
  message,
  title = 'Не удалось загрузить данные',
  onRetry,
  action,
}: ErrorStateProps) {
  return (
    <div className={styles.error} role="alert">
      <h2 className={styles.title}>{title}</h2>
      <p className={styles.message}>{message}</p>
      {onRetry || action ? (
        <div className={styles.actions}>
          {onRetry ? (
            <Button variant="secondary" onClick={onRetry}>
              Повторить
            </Button>
          ) : null}
          {action}
        </div>
      ) : null}
    </div>
  );
}
