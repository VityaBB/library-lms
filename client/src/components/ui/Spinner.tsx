import styles from './Spinner.module.css';

export function Spinner({ label = 'Загрузка' }: { label?: string }) {
  return <span className={styles.spinner} role="status" aria-label={label} />;
}

export function PageLoader({ label = 'Загрузка…' }: { label?: string }) {
  return (
    <div className={styles.pageLoader} role="status">
      <span className={styles.spinner} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function Skeleton({
  height = '1rem',
  width = '100%',
  className,
}: {
  height?: string;
  width?: string;
  className?: string;
}) {
  return (
    <div
      className={[styles.skeleton, className ?? ''].filter(Boolean).join(' ')}
      style={{ height, width }}
      aria-hidden="true"
    />
  );
}
