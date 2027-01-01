import styles from './Spinner.module.css';

export function Spinner() {
  return <svg data-spinner="" className={styles.spinner} viewBox="0 0 14 14" aria-hidden="true">
    <circle className={styles.track} cx="7" cy="7" r="5" />
    <circle className={styles.arc} cx="7" cy="7" r="5" />
  </svg>;
}
