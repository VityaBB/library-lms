import { Button } from './Button';
import styles from './Pagination.module.css';

export interface PaginationProps {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}

export function Pagination({ page, totalPages, onChange }: PaginationProps) {
  if (totalPages < 1) {
    return null;
  }

  return (
    <nav className={styles.pagination} aria-label="Пагинация">
      <Button variant="secondary" onClick={() => onChange(page - 1)} disabled={page <= 1}>
        Назад
      </Button>
      <span className={styles.info} aria-live="polite">
        Страница {page} из {totalPages}
      </span>
      <Button variant="secondary" onClick={() => onChange(page + 1)} disabled={page >= totalPages}>
        Вперёд
      </Button>
    </nav>
  );
}
