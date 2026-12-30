import { Fragment, useCallback, useRef, useState, type MouseEvent } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { ViewerState } from '../../../entities/session';
import popover from '../../../shared/ui/Popover.module.css';
import styles from './ProjectHeader.module.css';

const TILES = 8;
const tileOf = (name: string) => [...name].reduce((hash, char) => (hash * 31 + char.codePointAt(0)!) >>> 0, 7) % TILES + 1;

let closeDir: (() => boolean) | null = null;
export const closeDirPop = () => closeDir?.() ?? false;

export function ProjectHeader({ header, name, iconUrl, canReveal, phrase, onCopy, onReveal }: {
  header: ViewerState['header'] | null;
  name: string;
  iconUrl?: string;
  canReveal: boolean;
  phrase(key: string, args?: Record<string, unknown>): string;
  onCopy(text: string, notice: string): void;
  onReveal(): void;
}) {
  const [iconLoaded, setIconLoaded] = useState(false);
  const [dir, setDir] = useState({ open: false, left: 0, top: 0 });
  const opened = useRef<'key' | 'pointer' | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const attachDir = useCallback((panel: HTMLDivElement | null) => {
    if (!panel) return;
    const close = () => {
      if (!opened.current) return false;
      const byKey = opened.current === 'key';
      opened.current = null;
      const active = document.activeElement;
      if (active instanceof HTMLElement && panel.contains(active)) {
        if (byKey) button.current?.focus({ preventScroll: true });
        else active.blur();
      }
      setDir(current => ({ ...current, open: false }));
      return true;
    };
    const outside = (event: PointerEvent) => {
      if (!panel.contains(event.target as Node) && event.target !== button.current) close();
    };
    closeDir = close;
    addEventListener('pointerdown', outside);
    return () => {
      removeEventListener('pointerdown', outside);
      if (closeDir === close) closeDir = null;
    };
  }, []);

  const copy = (text: string, what: string) => onCopy(text, phrase('header.copied', { what, text }));
  const toggleDir = (event: MouseEvent<HTMLButtonElement>) => {
    if (closeDirPop()) return;
    const byKey = event.detail === 0;
    const { left, bottom } = event.currentTarget.getBoundingClientRect();
    opened.current = byKey ? 'key' : 'pointer';
    flushSync(() => setDir({ open: true, left: Math.round(left - 6), top: Math.round(bottom + 6) }));
    if (byKey) document.querySelector<HTMLElement>('#dirPop button:not([hidden])')?.focus({ preventScroll: true });
  };

  const rest = header ? [
    header.module,
    header.sourceSet && <span data-tip={phrase('header.sourceSet', { variant: header.variant })}>{header.sourceSet}</span>,
    header.variant,
  ].filter(Boolean).flatMap((part, index) => [index ? ' · ' : '', <Fragment key={index}>{part}</Fragment>]) : [];

  return <div className={styles.app} id="app">
    <span className={styles.tile} id="appTile" aria-hidden="true" hidden={iconLoaded}
      style={header ? { background: `var(--avatar-${tileOf(name)})` } : undefined}>{[...name][0] || ''}</span>
    <img className={styles.icon} id="appIcon" alt="" hidden={!iconLoaded} src={iconUrl} onLoad={() => setIconLoaded(true)} />
    <div className={styles.text}>
      <div className={styles.name} id="appName">{name}</div>
      <div className={styles.project} id="proj">
        <button className={styles.link} id="pjDir" ref={button} type="button" aria-haspopup="dialog" aria-expanded={dir.open} aria-controls="dirPop" onClick={toggleDir}>{header?.repoLeaf}</button>
        <button className={`${styles.link} ${styles.branch}`} id="pjBr" type="button" data-tip={phrase('brand.copyBranch')} hidden={!header?.branch} onClick={() => copy(header?.branch || '', phrase('header.copy.branch'))}>
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><circle cx="5" cy="3.5" r="1.5" /><circle cx="5" cy="12.5" r="1.5" /><circle cx="11" cy="5.5" r="1.5" /><path d="M5 5v6M11 7c0 2.5-6 2-6 4" /></svg>
          <span id="pjBrName">{header?.branch || ''}</span>
        </button>
        <span className={styles.rest} id="pjRest">{rest}</span>
      </div>
    </div>
    {createPortal(<div className={`${popover.popover} ${styles.dir}`} id="dirPop" ref={attachDir} role="dialog" aria-label={phrase('header.dir')}
      data-open={dir.open || undefined} style={{ left: `${dir.left}px`, top: `${dir.top}px` }}>
      <div className={styles.path} id="dirPath">{(header?.repo || '').split(/(?<=\/)/).flatMap((part, index) => [part, <wbr key={index} />])}</div>
      <div className={styles.actions}>
        <button type="button" id="dirCopy" onClick={() => { copy(header?.repo || '', phrase('header.copy.path')); closeDirPop(); }}>{phrase('header.dir.copy')}</button>
        <button type="button" id="dirReveal" hidden={!canReveal} onClick={() => { onReveal(); closeDirPop(); }}>{phrase('header.dir.reveal')}</button>
      </div>
    </div>, document.body)}
  </div>;
}
