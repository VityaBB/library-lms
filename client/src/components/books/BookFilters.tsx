import type { Author, BookSortField, Genre, SortOrder } from '../../types/api';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import styles from './BookFilters.module.css';

export interface BookFiltersProps {
  search: string;
  onSearchChange: (value: string) => void;
  genreId: string;
  onGenreChange: (value: string) => void;
  authorId: string;
  onAuthorChange: (value: string) => void;
  availableOnly: boolean;
  onAvailableChange: (value: boolean) => void;
  sort: BookSortField;
  onSortChange: (value: BookSortField) => void;
  order: SortOrder;
  onOrderChange: (value: SortOrder) => void;
  genres: Genre[];
  authors: Author[];
  hasActiveFilters: boolean;
  onReset: () => void;
}

export function BookFilters({
  search,
  onSearchChange,
  genreId,
  onGenreChange,
  authorId,
  onAuthorChange,
  availableOnly,
  onAvailableChange,
  sort,
  onSortChange,
  order,
  onOrderChange,
  genres,
  authors,
  hasActiveFilters,
  onReset,
}: BookFiltersProps) {
  return (
    <form
      className={styles.filters}
      aria-label="Фильтры каталога"
      onSubmit={(event) => {
        event.preventDefault();
      }}
    >
      <div className={styles.search}>
        <Input
          label="Поиск"
          type="search"
          placeholder="Название, автор или ISBN"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
        />
      </div>

      <Select label="Жанр" value={genreId} onChange={(event) => onGenreChange(event.target.value)}>
        <option value="">Все жанры</option>
        {genres.map((genre) => (
          <option key={genre.id} value={genre.id}>
            {genre.name}
          </option>
        ))}
      </Select>

      <Select
        label="Автор"
        value={authorId}
        onChange={(event) => onAuthorChange(event.target.value)}
      >
        <option value="">Все авторы</option>
        {authors.map((author) => (
          <option key={author.id} value={author.id}>
            {author.lastName} {author.firstName}
          </option>
        ))}
      </Select>

      <Select
        label="Сортировка"
        value={sort}
        onChange={(event) => onSortChange(event.target.value as BookSortField)}
      >
        <option value="title">По названию</option>
        <option value="publicationYear">По году публикации</option>
        <option value="createdAt">По дате добавления</option>
      </Select>

      <Select
        label="Порядок"
        value={order}
        onChange={(event) => onOrderChange(event.target.value as SortOrder)}
      >
        <option value="asc">По возрастанию</option>
        <option value="desc">По убыванию</option>
      </Select>

      <div className={styles.checkboxField}>
        <span className={styles.checkboxLabel}>Наличие</span>
        <label className={styles.checkboxControl} htmlFor="catalog-available">
          <input
            id="catalog-available"
            type="checkbox"
            checked={availableOnly}
            onChange={(event) => onAvailableChange(event.target.checked)}
          />
          <span>Только доступные</span>
        </label>
      </div>

      <Button
        variant="secondary"
        className={styles.resetButton}
        onClick={onReset}
        disabled={!hasActiveFilters}
      >
        Сбросить фильтры
      </Button>
    </form>
  );
}
