import styles from './VacantTab.module.css';

export function VacantTab({ shown, message, hint }: { shown: boolean; message: string; hint: string }) {
  return <section id="vacantView" className={styles.vacant} hidden={!shown}>
    <p className={styles.message} id="vacantMsg">{message}</p>
    <p className={styles.hint}>{hint}</p>
  </section>;
}
