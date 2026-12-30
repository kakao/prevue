import type { Connection, Message, ViewerState } from '../../../entities/session';
import popover from '../../../shared/ui/Popover.module.css';
import { statusOf } from '../model/status';
import styles from './StatusPill.module.css';

export function StatusPill({ state, connection = null, address, phrase, serverText }: {
  state: ViewerState | null;
  connection?: Connection | null;
  address: string;
  phrase(key: string, args?: Record<string, unknown>): string;
  serverText(message: Message | null): string;
}) {
  const kind = statusOf(state, connection);
  const time = state?.timing.find(part => part.head)?.text ?? '';

  function describe() {
    if (connection) return phrase(connection === 'lost' ? 'status.lost.short' : 'status.restarting');
    if (kind === 'busy') return serverText(state!.boardNote);
    if (kind === 'error') return time ? phrase('status.failed', { time }) : phrase('status.state.error');
    return time;
  }
  const text = describe();
  const named = connection || kind === 'none' || kind === 'error';
  const label = named ? text : [phrase(`status.state.${kind}`), text].filter(Boolean).join(' · ');

  return <div className={styles.status} id="status" role="group" tabIndex={0} data-state={kind} data-tip-card aria-label={label || undefined}>
    <span className={styles.dot} aria-hidden="true" /><span className={styles.text} id="statusText">{text}</span>
    <div className={`${popover.popover} ${styles.card}`} role="tooltip">
      <div className={styles.note} id="note">{serverText(state?.boardNote ?? null)}</div>
      <div className={styles.who} id="who">{serverText(state?.who ?? null)}</div>
      <div className={styles.settle} id="settle">{serverText(state?.settle ?? null)}</div>
      <div className={styles.timing} id="timing">{state?.timing.flatMap((part, index) => [
        <span key={`label${index}`} className={part.over ? styles.over : undefined}>{serverText(part.label)}</span>,
        <b key={`time${index}`} className={part.over ? styles.over : undefined}>{part.text}</b>,
      ])}</div>
      <div className={styles.where} id="where">{state ? address : ''}</div>
    </div>
  </div>;
}
