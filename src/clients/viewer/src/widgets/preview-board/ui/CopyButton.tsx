import { useCallback, useRef, useState } from 'react';
import { useMessages } from '../../../shared/i18n/context';
import css from './PreviewCard.module.css';

export function CopyButton({ text }: { text: string }) {
  const { phrase } = useMessages();
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const attach = useCallback(() => () => clearTimeout(timer.current), []);
  const copy = () => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setDone(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(false), 1500);
  };
  return <button className={css.copy} type="button" ref={attach} aria-label={phrase(done ? 'card.copied' : 'card.copyError')} onClick={copy}>
    <span className={css.copyLabel}>
      <span aria-hidden="true" data-on={!done || undefined}>{phrase('card.copyError')}</span>
      <span aria-hidden="true" data-on={done || undefined}>{phrase('card.copied')}</span>
    </span>
    <span className={css.announce} aria-live="polite">{done ? phrase('card.copied') : ''}</span>
  </button>;
}
