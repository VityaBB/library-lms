import { Link } from 'react-router-dom';
import styles from './NotFoundPage.module.css';

export function ForbiddenPage() {
  return (
    <section className={styles.page} aria-labelledby="forbidden-title">
      <p className={styles.code}>403</p>
      <h1 id="forbidden-title" className={styles.title}>
        Доступ запрещён
      </h1>
      <p className={styles.text}>
        Недостаточно прав для просмотра этого раздела. Войдите под подходящей учётной записью.
      </p>
      <Link className={styles.link} to="/">
        Вернуться в каталог
      </Link>
    </section>
  );
}
