import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { fetchPreviewFiles, post } from '../runtime/api';
import { applyReveal, cancelReveal, reveal } from '../runtime/board';
import { motionMs } from '../runtime/motion';
import { flash } from '../runtime/capsule';
import type { Connection } from '../session';
import { store } from '../runtime/store';
import { hideReactKeys, useHost } from '../host';
import { matchFile, type FileEntry, type FileMatch, type PreviewFile } from '../match';
import { moduleOf } from '../module-name';
import { useMessages, type Messages } from '../messages';
import { activeKey, type ViewerState } from '../state';
import { closeGallery } from '../gallery/layer';
import { OpenIcon } from './FileIcon';


const ROWS = 8, CHANGED = 5;

type BestFn = { fn: string; idx: Set<number>; more: number };
export type SearchRow = { f: FileEntry; m?: FileMatch; fn: BestFn | null };
type Section = { title?: string; rows: SearchRow[] };

const NO_RECENT: string[] = [];
const named = (files: PreviewFile[]): FileEntry[] => files.map(f => ({ ...f, name: f.rel.split('/').pop()! }));

function bestFn(m?: FileMatch): BestFn | null {
  if (!m || !m.fns.size) return null;
  let best: [string, Set<number>] | null = null;
  for (const [fn, idx] of m.fns) if (!best || idx.size > best[1].size) best = [fn, idx];
  return { fn: best![0], idx: best![1], more: m.fns.size - 1 };
}

function compute(files: FileEntry[] | null, query: string, recent: string[]) {
  const w = query.trim().split(/\s+/).filter(Boolean);
  if (!files) return { sections: [] as Section[], more: 0, empty: !w.length, loading: true };
  if (!w.length) {
    const byPath = new Map(files.map(f => [f.path, f]));
    const changed = files.slice(0, CHANGED);
    const seen = new Set(changed.map(f => f.path));
    const opened = recent.map(p => byPath.get(p)).filter((f): f is FileEntry => !!f && !seen.has(f.path));
    const room = ROWS - changed.length;
    const more = opened.length < room ? files.slice(CHANGED).filter(f => !opened.includes(f)).slice(0, room - opened.length) : [];
    const sections: Section[] = [{ title: 'quickopen.changed', rows: [...changed, ...more].map(f => ({ f, fn: null })) }];
    if (opened.length) sections.push({ title: 'quickopen.opened', rows: opened.slice(0, room).map(f => ({ f, fn: null })) });
    return { sections, more: 0, empty: true, loading: false };
  }
  const hits: Array<{ f: FileEntry; m: FileMatch }> = [];
  for (const f of files) { const m = matchFile(w, f); if (m) hits.push({ f, m }); }
  hits.sort((a, b) => b.m.score - a.m.score || b.f.mtime - a.f.mtime);
  const rows = hits.slice(0, ROWS).map(h => ({ ...h, fn: bestFn(h.m) }));
  return { sections: rows.length ? [{ rows }] : [], more: Math.max(0, hits.length - ROWS), empty: false, loading: false };
}

function Marked({ text, idx }: { text: string; idx?: Set<number> }) {
  if (!idx?.size) return text;
  const runs: Array<[string, boolean]> = [];
  [...text].forEach((c, i) => {
    const hit = idx.has(i), last = runs[runs.length - 1];
    if (last && last[1] === hit) last[0] += c; else runs.push([c, hit]);
  });
  return runs.map(([run, on], k) => on ? <b key={k}>{run}</b> : run);
}

const ARROW = <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8h10M9 4l4 4-4 4" /></svg>;

let px = -1, py = -1, real = false;
addEventListener('mousemove', e => { real = e.screenX !== px || e.screenY !== py; px = e.screenX; py = e.screenY; }, true);

export const FileSearch = memo(function FileSearch({ files, ready, query, sel, recent = NO_RECENT, fieldRef, onQuery, onSelect, onPick, onEscape, onLeave }: {
  files: PreviewFile[] | null;
  ready: boolean;
  query: string;
  sel: number;
  recent?: string[];
  fieldRef?: (field: HTMLInputElement | null) => void;
  onQuery(query: string, sel: number): void;
  onSelect(sel: number): void;
  onPick?(row: SearchRow): void;
  onEscape?(): void;
  onLeave?(to: Element | null): void;
}) {
  const { phrase } = useMessages();
  const col = useRef<HTMLDivElement>(null), list = useRef<HTMLDivElement>(null);
  const [field, setField] = useState<HTMLInputElement | null>(null);
  const latest = useRef({ fieldRef, onQuery });
  latest.current = { fieldRef, onQuery };
  const bind = useCallback((el: HTMLInputElement | null) => { setField(el); latest.current.fieldRef?.(el); }, []);
  const entries = useMemo(() => files && named(files), [files]);
  const { sections, more, empty, loading } = useMemo(() => compute(entries, query, recent), [entries, query, recent]);
  const items = useMemo(() => sections.flatMap(s => s.rows), [sections]);
  const at = Math.min(sel, items.length - 1);
  useLayoutEffect(() => { if (sel > at) onSelect(at); }, [sel, at]);

  useLayoutEffect(() => {
    if (!field) return;
    const input = () => latest.current.onQuery(field.value, field.value.trim() ? 0 : -1);
    field.addEventListener('input', input);
    return () => field.removeEventListener('input', input);
  }, [field]);
  useLayoutEffect(() => {
    hideReactKeys(col.current!);
    col.current!.querySelectorAll('*').forEach(hideReactKeys);
    if (at >= 0) list.current!.querySelector(`.qo-row[data-i="${at}"]`)?.scrollIntoView({ block: 'nearest' });
  });

  const keydown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      const d = e.key === 'ArrowDown' ? 1 : -1;
      onSelect(at < 0 ? (d > 0 ? 0 : items.length - 1) : (at + d + items.length) % items.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const row = items[Math.max(0, at)];
      if (row) onPick?.(row);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (e.currentTarget.value) { e.currentTarget.value = ''; onQuery('', -1); } else onEscape?.();
    }
  };

  const row = (it: SearchRow, i: number) => <div key={it.f.path} className={i === at ? 'qo-row sel' : 'qo-row'} role="option" aria-selected={i === at}
    data-i={i} style={{ '--i': i } as CSSProperties} data-tip={it.f.rel}
    onMouseDown={e => e.preventDefault()}
    onMouseMove={() => { if (real && at !== i) onSelect(i); }}
    onClick={() => onPick?.(it)}>
    <span className="qo-arrow">{ARROW}</span>
    <span className="qo-name"><Marked text={it.f.name} idx={it.m?.name} /></span>
    {it.fn && <span className="qo-fn">{'› '}<Marked text={it.fn.fn} idx={it.fn.idx} />{it.fn.more ? <span className="qo-fn-more">{` +${it.fn.more}`}</span> : null}</span>}
    <span className="qo-mod">{moduleOf(it.f.module)}</span>
  </div>;

  let note: ReactNode = null;
  if (loading || (!ready && !items.length)) note = <div className="qo-none">{phrase('quickopen.loading')}</div>;
  else if (!items.length) note = empty ? <div className="qo-none">{phrase('quickopen.none')}</div>
    : <div className="qo-none">{phrase('quickopen.noMatch', { q: query.trim() })}<div className="qo-why">{phrase('quickopen.noMatch.why')}</div></div>;
  let i = 0;
  return <div className="qo-col" ref={col} onMouseDown={e => { if (e.target !== field) e.preventDefault(); }}>
    <label className="qo-field">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></svg>
      <input id="q" type="search" ref={bind} placeholder={phrase('quickopen.placeholder')} autoComplete="off" spellCheck={false}
        aria-label={phrase('quickopen.field')} aria-controls="qoIn" onKeyDown={keydown} onBlur={e => onLeave?.(e.relatedTarget as Element | null)} />
      <kbd className="qo-esc" aria-hidden="true">esc</kbd>
    </label>
    <div className="qo-in" id="qoIn" role="listbox" aria-label={phrase('quickopen.list')} ref={list}>
      {note}
      {sections.map((s, k) => [
        s.title ? <div key={`h${k}`} className="qo-h">{phrase(s.title)}</div> : null,
        ...s.rows.map(it => row(it, i++)),
      ])}
      {more ? <div className="qo-foot">{phrase('quickopen.more', { n: more })}</div> : null}
    </div>
    <div className="qo-hint">
      <span className="qo-keys" aria-hidden="true"><span>{phrase('quickopen.keys.move')}</span><span>{phrase('quickopen.keys.open')}</span><span>{phrase('quickopen.keys.close')}</span></span>
    </div>
  </div>;
});

export function QuickOpenPalette({ hosts, children }: { hosts?: { sheet: HTMLElement; curtain: HTMLElement }; children?: ReactNode }) {
  const { place } = useHost(hosts?.sheet);
  return place(children, (ref, body) => <><div className="qo-curtain on" id="qoCurtain" /><div className="qo-sheet on" id="qoSheet" ref={ref}>{body}</div></>);
}


export type QuickOpenHosts = { sheet: HTMLElement; curtain: HTMLElement };
type Search = { open: boolean; files: PreviewFile[] | null; ready: boolean; query: string; sel: number; recent: string[] };
let search: Search = { open: false, files: null, ready: false, query: '', sel: -1, recent: [] };
const listeners = new Set<() => void>();
function update(next: Partial<Search>, quiet = false) {
  if ((Object.keys(next) as Array<keyof Search>).every(k => search[k] === next[k])) return;
  search = { ...search, ...next };
  if (!quiet) for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const snapshot = () => search;

let parts: QuickOpenHosts | null = null, field: HTMLInputElement | null = null, button: HTMLElement | null = null;
let returnTo: HTMLElement | null = null, closeOnDraw = 0, entering = false, settling = false, lastActive: string | null = null;
let asked = 0;

const recentSlot = () => 'prevue.recent:' + (store.st?.header.repo || '');
function readRecent(): string[] { try { return JSON.parse(localStorage.getItem(recentSlot()) || '[]'); } catch { return []; } }
function remember(path: string | null | undefined, quiet = false) {
  if (!path) return;
  const l = [path, ...readRecent().filter(p => p !== path)].slice(0, 20);
  try { localStorage.setItem(recentSlot(), JSON.stringify(l)); } catch {}
  update({ recent: l }, quiet);
}

async function load() {
  const n = ++asked;
  const next = await fetchPreviewFiles().then(d => ({ ready: d.ready, files: d.files }), () => ({ files: [], ready: true }));
  if (n === asked) update(next);
}

export function openQuickOpen(opener: Element | null = null) {
  if (!parts) return;
  if (!search.open) {
    const { sheet, curtain } = parts;
    entering = true;
    returnTo = opener && opener !== document.body ? opener as HTMLElement : null;
    button?.setAttribute('aria-expanded', 'true');
    sheet.hidden = false; curtain.hidden = false; sheet.classList.remove('closing');
    update({ open: true, query: '', sel: -1, recent: readRecent() });
    requestAnimationFrame(() => { if (search.open) { curtain.classList.add('on'); sheet.classList.add('on'); } });
    load();
  }
  field?.focus({ preventScroll: true }); field?.select();
}

export function closeQuickOpen(instant = false, back = false) {
  closeOnDraw = 0;
  if (!search.open || !parts) return;
  const { sheet, curtain } = parts;
  if (field) { field.value = ''; field.blur(); }
  if (back && returnTo?.isConnected) returnTo.focus({ preventScroll: true });
  returnTo = null;
  update({ open: false });
  button?.setAttribute('aria-expanded', 'false');
  curtain.classList.remove('on'); sheet.classList.remove('on');
  if (instant) { sheet.hidden = true; curtain.hidden = true; return; }
  sheet.classList.add('closing');
  setTimeout(() => { if (!search.open) { sheet.hidden = true; curtain.hidden = true; sheet.classList.remove('closing'); } }, motionMs('--duration-short4'));
}

export function previewFilesChanged() { if (search.open) load(); }

function arm() {
  const t = closeOnDraw = performance.now();
  setTimeout(() => { if (closeOnDraw === t) closeQuickOpen(); }, 1500);
}

async function pick(it: SearchRow, { phrase, daemonText }: Messages) {
  const f = it.f, st = store.st, fn = it.fn ? it.fn.fn : null;
  remember(f.path, true);
  if (f.path === activeKey(st)) {
    closeGallery();
    reveal(f.path, fn);
    if (st?.screen === 'focus' && st.focus) { arm(); post('/viewer/exit'); }
    else { closeQuickOpen(); applyReveal(); }
    return;
  }
  reveal(f.path, fn);
  arm();
  const r = await post('/viewer/open', { file: f.path }).then(r => r.json()).catch((e: Error) => ({ ok: false, message: phrase('open.failed', { why: e.message }) }));
  if (r.ok) return;
  closeOnDraw = 0; cancelReveal();
  flash(daemonText(r.message) || phrase('open.cannot'));
}

const bindField = (el: HTMLInputElement | null) => { if (el) field = el; else if (field && !field.isConnected) field = null; };
const setQuery = (query: string, sel: number) => update({ query, sel });
const setSel = (sel: number) => update({ sel });
const escape = () => closeQuickOpen(false, true);
const leave = (to: Element | null) => { if (search.open && parts && to && !parts.sheet.contains(to) && to !== button) closeQuickOpen(); };

export const QuickOpenButton = memo(function QuickOpenButton({ host }: { host?: HTMLElement | null }) {
  const { phrase } = useMessages();
  const { element, place } = useHost(host);
  useLayoutEffect(() => {
    if (!element) return;
    button = element;
    element.dataset.tip = phrase('rail.open.tip');
    element.setAttribute('aria-label', phrase('rail.open.label'));
    const click = (e: MouseEvent) => (search.open ? closeQuickOpen(false, true) : openQuickOpen(e.detail === 0 ? element : null));
    element.addEventListener('click', click);
    return () => { element.removeEventListener('click', click); button = null; };
  }, [element, phrase]);
  const body = <>
    <OpenIcon /><span className="rail-open-t">{phrase('rail.open')}</span><kbd>⌘K</kbd>
  </>;
  return place(body, (ref, children) => <button className="rail-open" id="railOpen" ref={ref} type="button" aria-haspopup="listbox" aria-expanded="false" aria-controls="qoSheet">{children}</button>);
});

export function QuickOpen({ state, draw, connection, hosts }: { state: ViewerState | null; draw: number; connection: Connection | null; hosts: QuickOpenHosts }) {
  const messages = useMessages();
  const s = useSyncExternalStore(subscribe, snapshot);

  useLayoutEffect(() => {
    parts = hosts;
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (search.open && !hosts.sheet.contains(t) && !hosts.curtain.contains(t) && !button?.contains(t)) closeQuickOpen();
    };
    const curtain = () => closeQuickOpen(false, true);
    document.addEventListener('pointerdown', outside, true);
    hosts.curtain.addEventListener('click', curtain);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      hosts.curtain.removeEventListener('click', curtain);
      parts = null;
    };
  }, [hosts]);
  useLayoutEffect(() => {
    if (!state) return;
    const a = activeKey(state);
    if (a && a !== lastActive) { lastActive = a; remember(a); }
    if (closeOnDraw && state.screen !== 'empty') closeQuickOpen(true);
  }, [draw]);
  useLayoutEffect(() => { if (connection === 'lost') closeQuickOpen(true); }, [connection]);
  useLayoutEffect(() => {
    if (entering) {
      hosts.sheet.classList.add('enter');
      entering = false; settling = true;
      requestAnimationFrame(() => { settling = false; });
    } else if (!settling) hosts.sheet.classList.remove('enter');
  });

  const onPick = useCallback((it: SearchRow) => pick(it, messages), [messages]);
  const box = <FileSearch files={s.files} ready={s.ready} query={s.query} sel={s.sel} recent={s.recent}
    fieldRef={bindField} onQuery={setQuery} onSelect={setSel} onPick={onPick} onEscape={escape} onLeave={leave} />;
  return <QuickOpenPalette hosts={hosts}>{box}</QuickOpenPalette>;
}
