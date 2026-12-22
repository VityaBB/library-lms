import { Link } from 'react-router-dom';
import { formatAuthors } from '../../lib/format';
import type { Book } from '../../types/api';
import { Badge } from '../ui/Badge';
import styles from './BookCard.module.css';

export interface BookCardProps {
  book: Book;
}

export function BookCard({ book }: BookCardProps) {
  const available = book.availableCopies > 0;
  const metaParts = [book.genre?.name, book.publicationYear ? String(book.publicationYear) : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <article className={styles.card} data-testid="book-card">
      <Link
        to={`/books/${book.id}`}
        className={styles.coverLink}
        aria-label={`Открыть книгу «${book.title}»`}
      >
        {book.coverUrl ? (
          <img src={book.coverUrl} alt="" className={styles.cover} loading="lazy" />
        ) : (
          <span className={styles.coverPlaceholder} aria-hidden="true">
            Нет обложки
          </span>
        )}
      </Link>

      <div className={styles.body}>
        <h2 className={styles.title}>
          <Link to={`/books/${book.id}`} className={styles.titleLink}>
            {book.title}
          </Link>
        </h2>
        <p className={styles.authors}>
          {book.authors.length > 0 ? formatAuthors(book.authors) : 'Автор не указан'}
        </p>
        <p className={styles.meta}>{metaParts || 'Жанр и год не указаны'}</p>
        <div className={styles.footer}>
          <Badge tone={available ? 'success' : 'neutral'}>
            {available
              ? `Доступно: ${book.availableCopies} из ${book.totalCopies}`
              : 'Нет в наличии'}
          </Badge>
        </div>
      </div>
    </article>
  );
}
