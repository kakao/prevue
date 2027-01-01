import { memo, useCallback, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { fileListMessage, type FileListFailure } from '../../../entities/preview-files';
import { useMessages } from '../../../shared/i18n/context';
import { moduleOf } from '../../../shared/lib/module-name';
import type { SearchFile } from '../model/match';
import type { Choice } from '../model/quick-open';
import { firstSelection, named, searchFiles, selectedAt, stepSelection, type SearchRow } from '../model/results';
import styles from './QuickOpen.module.css';

const NO_RECENT: string[] = [];
const ARROW = <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8h10M9 4l4 4-4 4" /></svg>;

function Marked({ text, idx }: { text: string; idx?: Set<number> }) {
  if (!idx?.size) return text;
  const runs: Array<[string, boolean]> = [];
  [...text].forEach((c, i) => {
    const hit = idx.has(i), last = runs[runs.length - 1];
    if (last && last[1] === hit) last[0] += c; else runs.push([c, hit]);
  });
  return runs.map(([run, on], k) => on ? <b key={k}>{run}</b> : run);
}

export const FileSearch = memo(function FileSearch({ files, ready, failure, recent = NO_RECENT, initialQuery = '', asked, onPick, onEscape, onLeave }: {
  files: SearchFile[] | null;
  ready: boolean;
  failure?: FileListFailure;
  recent?: string[];
  initialQuery?: string;
  asked?: number;
  onPick?(choice: Choice): void;
  onEscape?(): void;
  onLeave?(to: Element | null): void;
}) {
  const { phrase } = useMessages();
  const [query, setQuery] = useState(initialQuery);
  const [chosen, setChosen] = useState(firstSelection(initialQuery));
  const pointerMoved = useRef(false);
  const entries = useMemo(() => files && named(files), [files]);
  const { sections, more, empty, loading } = useMemo(() => searchFiles(entries, query, recent), [entries, query, recent]);
  const rows = useMemo(() => sections.flatMap(s => s.rows), [sections]);
  const at = selectedAt(chosen, rows.length);

  const search = (text: string) => { setQuery(text); setChosen(firstSelection(text)); };
  const pick = (row: SearchRow) => onPick?.({ path: row.file.path, fn: row.fn?.fn ?? null });

  const bindField = useCallback((field: HTMLInputElement | null) => {
    if (!field) return;
    const input = () => search(field.value);
    field.addEventListener('input', input);
    return () => field.removeEventListener('input', input);
  }, []);
  const askField = useCallback((label: HTMLLabelElement | null) => {
    const field = asked === undefined ? null : label?.control as HTMLInputElement | null | undefined;
    field?.focus({ preventScroll: true });
    field?.select();
  }, [asked]);
  const watchPointer = useCallback((list: HTMLDivElement | null) => {
    if (!list) return;
    let last: { x: number; y: number } | null = null;
    const move = (e: MouseEvent) => {
      pointerMoved.current = !!last && (e.screenX !== last.x || e.screenY !== last.y);
      last = { x: e.screenX, y: e.screenY };
    };
    addEventListener('mousemove', move, true);
    return () => removeEventListener('mousemove', move, true);
  }, []);
  const reveal = useCallback((row: HTMLDivElement | null) => { row?.scrollIntoView({ block: 'nearest' }); }, [at, rows]);

  const keydown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (rows.length) setChosen(stepSelection(at, e.key === 'ArrowDown' ? 1 : -1, rows.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const row = rows[Math.max(0, at)];
      if (row) pick(row);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (e.currentTarget.value) { e.currentTarget.value = ''; search(''); } else onEscape?.();
    }
  };

  const option = (row: SearchRow, i: number) => <div key={row.file.path} className={styles.row} role="option" aria-selected={i === at}
    data-tip={row.file.rel} ref={i === at ? reveal : undefined}
    onMouseDown={e => e.preventDefault()}
    onMouseMove={() => { if (pointerMoved.current && at !== i) setChosen(i); }}
    onClick={() => pick(row)}>
    <span className={styles.arrow}>{ARROW}</span>
    <span className={styles.name}><Marked text={row.file.name} idx={row.match?.name} /></span>
    {row.fn && <span className={styles.fn}>{'› '}<Marked text={row.fn.fn} idx={row.fn.idx} />{row.fn.more ? <span className={styles.fnMore}>{` +${row.fn.more}`}</span> : null}</span>}
    <span className={styles.module}>{moduleOf(row.file.module)}</span>
  </div>;

  let note: ReactNode = null;
  if (!rows.length) note = failure || loading || !ready || empty
    ? <div className={styles.none} role="status">{phrase(fileListMessage(failure, ready && !loading))}</div>
    : <div className={styles.none}>{phrase('quickopen.noMatch', { q: query.trim() })}<div className={styles.why}>{phrase('quickopen.noMatch.why')}</div></div>;
  let i = 0;
  return <div className={styles.panel} onMouseDown={e => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); }}>
    <label className={styles.field} ref={askField}>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></svg>
      <input id="q" type="search" ref={bindField} defaultValue={initialQuery} placeholder={phrase('quickopen.placeholder')} autoComplete="off" spellCheck={false}
        aria-label={phrase('quickopen.field')} aria-controls="qoIn" onKeyDown={keydown} onBlur={e => onLeave?.(e.relatedTarget)} />
      <kbd aria-hidden="true">esc</kbd>
    </label>
    <div className={styles.list} id="qoIn" role="listbox" aria-label={phrase('quickopen.list')} ref={watchPointer}>
      {note ?? sections.map((s, k) => [
        s.title ? <div key={`h${k}`} className={styles.heading}>{phrase(s.title)}</div> : null,
        ...s.rows.map(row => option(row, i++)),
      ])}
      {more ? <div className={styles.more}>{phrase('quickopen.more', { n: more })}</div> : null}
    </div>
    <div className={styles.hint}>
      <span className={styles.keys} aria-hidden="true"><span>{phrase('quickopen.keys.move')}</span><span>{phrase('quickopen.keys.open')}</span><span>{phrase('quickopen.keys.close')}</span></span>
    </div>
  </div>;
});
