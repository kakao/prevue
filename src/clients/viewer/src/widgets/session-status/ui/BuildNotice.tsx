import styles from './BuildNotice.module.css';

export function BuildNotice({ pending, text }: { pending: boolean; text: string }) {
  return <aside className={styles.notice} id="buildNotice" role="status" hidden={!pending}>{text}</aside>;
}
