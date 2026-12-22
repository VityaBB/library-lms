import type { Book } from '../../types/api';
import { BookCard } from './BookCard';
import styles from './BookGrid.module.css';

export function BookGrid({ books }: { books: Book[] }) {
  return (
    <div className={styles.grid}>
      {books.map((book) => (
        <BookCard key={book.id} book={book} />
      ))}
    </div>
  );
}
