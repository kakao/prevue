import { useCallback } from 'react';
import { useMessages } from '../../../shared/i18n/context';
import { watchHeader } from '../dom/fit-header';
import styles from './WorkspaceHeader.module.css';

export type HeaderView = { board: string | null; name: string; fn: string | null; tip: string };

const BACK = <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10 3.5 5.5 8l4.5 4.5" /></svg>;

function markWorkspace(back: HTMLButtonElement | null) {
  if (!back) return;
  document.body.classList.add('ws');
  return () => document.body.classList.remove('ws');
}

export function WorkspaceBack({ header, onExit }: { header: HeaderView | null; onExit?(): void }) {
  const { phrase } = useMessages();
  return <button className={styles.back} id="back" type="button" hidden={!header} ref={header ? markWorkspace : undefined} onClick={onExit}>
    {header && <>{BACK}<span id="backName">{header.board ?? phrase('nav.board')}</span></>}
  </button>;
}

export function WorkspaceTitle({ header }: { header: HeaderView | null }) {
  const { board, name, fn } = header ?? {};
  const fit = useCallback((title: HTMLDivElement | null) => {
    if (title && name !== undefined) return watchHeader(title);
  }, [board, name, fn]);
  return <div className={styles.title} id="wsTitle" hidden={!header} data-tip={header?.tip} ref={fit}>
    {header && <><span className={styles.name} id="wsName">{name}</span><span className={styles.fn} id="wsFn" hidden={!fn}>{fn}</span></>}
  </div>;
}
