import { Link } from 'react-router-dom';
import type { Author } from '../../types/api';
import styles from '../../pages/admin/AdminPages.module.css';

export interface AuthorMultiSelectProps {
  authors: Author[];
  value: string[];
  onChange: (value: string[]) => void;
  error?: string | undefined;
}

export function AuthorMultiSelect({ authors, value, onChange, error }: AuthorMultiSelectProps) {
  const toggle = (authorId: string, checked: boolean) => {
    if (checked) {
      if (!value.includes(authorId)) {
        onChange([...value, authorId]);
      }
    } else {
      onChange(value.filter((id) => id !== authorId));
    }
  };

  return (
    <div className={styles.fieldGroup}>
      <span className={styles.fieldLabel}>
        Авторы * <span className={styles.muted}>(выбрано: {value.length}, от 1 до 10)</span>
      </span>

      {authors.length === 0 ? (
        <p className={styles.muted} style={{ margin: 0 }}>
          Авторов пока нет.{' '}
          <Link to="/admin/authors" className={styles.linkButton}>
            Добавить автора
          </Link>
        </p>
      ) : (
        <div className={styles.authorPicker} role="group" aria-label="Авторы книги">
          {authors.map((author) => {
            const checked = value.includes(author.id);
            const disabled = !checked && value.length >= 10;
            return (
              <label key={author.id} className={styles.authorOption}>
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled}
                  onChange={(event) => toggle(author.id, event.target.checked)}
                />
                <span>
                  {author.lastName} {author.firstName}
                </span>
              </label>
            );
          })}
        </div>
      )}

      {error ? (
        <p className={styles.errorText} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
