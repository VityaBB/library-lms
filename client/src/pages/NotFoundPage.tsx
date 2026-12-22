import { Link } from 'react-router-dom';
import styles from './NotFoundPage.module.css';

export function NotFoundPage() {
  return (
    <section className={styles.page} aria-labelledby="not-found-title">
      <p className={styles.code}>404</p>
      <h1 id="not-found-title" className={styles.title}>
        Страница не найдена
      </h1>
      <p className={styles.text}>Возможно, адрес введён с ошибкой или страница была перемещена.</p>
      <Link className={styles.link} to="/">
        Вернуться в каталог
      </Link>
    </section>
  );
}
