import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { post } from '../runtime/api';
import { hideOnce, showOnce } from '../runtime/capsule';
import { motionMs, motionToken, reduced } from '../runtime/motion';
import { hideReactKeys, useHost } from '../host';
import { useMessages } from '../messages';
import type { ViewerState } from '../state';
import { QuickOpenButton } from './QuickOpen';
import { FileIcon } from './FileIcon';
import { fit, fontOf, measure } from './fit';
import { closeGallery } from '../gallery/layer';

type Tab = ViewerState['tabs'][number];
const SHARED_ONCE = 'prevue.sharedOnce';
const isShared = (sourceSet: string | null | undefined) => Boolean(sourceSet && !sourceSet.startsWith('android'));
const NONE: Tab[] = [];

let lastInput: 'key' | 'pointer' = 'pointer';
addEventListener('keydown', () => { lastInput = 'key'; }, true);
addEventListener('pointerdown', () => { lastInput = 'pointer'; }, true);

const narrow = matchMedia('(max-width: 640px)');
let setDrawer = (_open: boolean) => {};
const drawerOpen = () => document.body.classList.contains('rail-drawer');
export const closeRailDrawer = () => { if (!drawerOpen()) return false; setDrawer(false); return true; };

let railTabs: Tab[] = [];
export function stepTab(d: number) {
  const i = railTabs.findIndex(t => t.active);
  const t = railTabs[Math.max(0, Math.min(railTabs.length - 1, i + d))];
  if (t) { if (t.active) closeGallery(); else post('/viewer/tab', { key: t.key }); }
}
export function jumpTab(n: number) {
  const t = railTabs[n - 1];
  if (t) { if (t.active) closeGallery(); else post('/viewer/tab', { key: t.key }); }
}
export const tabCount = () => railTabs.length;

const MOD_MIN = 56;
function layout(rail: HTMLElement, list: HTMLElement, force = false) {
  const els = [...list.querySelectorAll<HTMLElement>('.rt:not(.leaving)')];
  if (!els.length || rail.hidden) return;
  const part = (el: HTMLElement, name: string) => el.querySelector<HTMLElement>(name)!;
  const nf = fontOf(part(els[0], '.rt-name')), mf = fontOf(part(els[0], '.rt-mod'));
  const gap = parseFloat(getComputedStyle(els[0]).columnGap) || 0;
  const key = (el: HTMLElement) => el.dataset.name + '|' + part(el, '.rt-mod').textContent + '|' + rail.clientWidth;
  const dirty = els.filter(el => force || el.dataset.fitted !== key(el));
  if (!dirty.length) return;
  for (const el of dirty) part(el, '.rt-mod').style.maxWidth = '0px';
  const totals = dirty.map(el => part(el, '.rt-name').clientWidth + (part(el, '.rt-mod').textContent ? gap : 0));
  dirty.forEach((el, i) => {
    const name = part(el, '.rt-name'), mod = part(el, '.rt-mod'), total = totals[i];
    let room = total;
    if (mod.textContent) {
      const m = Math.min(Math.ceil(measure(mod.textContent, mf)), Math.max(total - gap - Math.ceil(measure(el.dataset.name!, nf)), MOD_MIN));
      mod.style.maxWidth = m + 'px';
      room = total - gap - m;
    } else mod.style.maxWidth = '';
    name.textContent = fit(el.dataset.name!, room, nf);
    el.dataset.fitted = key(el);
  });
}

function RailRow({ tab, leaving, enter, onGone, observe, onPress }: {
  tab: Tab;
  leaving: boolean;
  enter: boolean;
  onGone: (key: string) => void;
  observe: (el: HTMLElement | null, on: boolean) => void;
  onPress: (key: string, row: HTMLElement) => void;
}) {
  const { phrase } = useMessages();
  const row = useRef<HTMLDivElement>(null);
  const [entering, setEntering] = useState(enter);
  useLayoutEffect(() => {
    const el = row.current!;
    hideReactKeys(el);
    observe(el, true);
    let frame = 0;
    if (entering) frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => setEntering(false)); });
    return () => { cancelAnimationFrame(frame); observe(el, false); };
  }, []);
  useLayoutEffect(() => {
    if (!leaving) return;
    const el = row.current!;
    if (reduced.matches || document.hidden) { onGone(tab.key); return; }
    const drop = (e?: TransitionEvent) => { if (!e || (e.target === el && e.propertyName === 'height')) onGone(tab.key); };
    el.addEventListener('transitionend', drop);
    const timer = setTimeout(drop, motionMs('--duration-medium1') + 200);
    return () => { el.removeEventListener('transitionend', drop); clearTimeout(timer); };
  }, [leaving]);

  const shared = isShared(tab.sourceSet);
  const close = () => post('/viewer/close', { key: tab.key });
  return <div ref={row} role="tab" data-key={tab.key} data-name={tab.name} aria-selected={tab.active}
    className={['rt', tab.active && 'active', tab.stale && 'stale', entering && 'entering', leaving && 'leaving'].filter(Boolean).join(' ')}
    data-tip={shared ? tab.title + '\n' + phrase('tabs.sharedTip') : tab.title}
    onPointerDown={e => { if (e.button === 0 && !(e.target as Element).closest('.rt-x')) onPress(tab.key, e.currentTarget); }}
    onClick={() => { if (tab.active) { closeRailDrawer(); closeGallery(); } else post('/viewer/tab', { key: tab.key }); }}
    onAuxClick={e => { if (e.button === 1) { e.preventDefault(); close(); } }}>
    <FileIcon shared={shared} />
    <span className="rt-name" />
    <span className="rt-mod">{((tab.dim || '') + (tab.module ? ' · ' + tab.module : '')).replace(/^\s*·\s*/, '')}</span>
    <button type="button" className="rt-x" tabIndex={-1} aria-label={phrase('tabs.close')} onClick={e => { e.stopPropagation(); close(); }}>
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="m5 5 6 6M11 5l-6 6" /></svg>
    </button>
  </div>;
}

export type RailHosts = { rail: HTMLElement; list: HTMLElement; empty: HTMLElement; open: HTMLElement; all: HTMLElement; toggle: HTMLElement; scrim: HTMLElement };

export function FileRail({ tabs, screen, gallery = false, hosts }: { tabs: Tab[] | null; screen: ViewerState['screen'] | null; gallery?: boolean; hosts?: RailHosts }) {
  const { phrase } = useMessages();
  const { element: list, place } = useHost(hosts?.list);
  const [rail, setRail] = useState<HTMLElement | null>(null);
  const [empty, setEmpty] = useState<HTMLElement | null>(null);
  const railEl = hosts?.rail ?? rail, emptyEl = hosts?.empty ?? empty;
  const glider = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLElement | null>(null);
  listRef.current = list;
  const current = tabs ?? NONE;
  const on = screen !== 'focus';

  const seen = useRef(current);
  const [leaving, setLeaving] = useState<Tab[]>([]);
  if (seen.current !== current) {
    const keys = new Set(current.map(t => t.key));
    const gone = seen.current.filter(t => !keys.has(t.key) && !leaving.some(l => l.key === t.key));
    if (gone.length || leaving.some(l => keys.has(l.key))) setLeaving([...leaving.filter(l => !keys.has(l.key)), ...gone]);
    seen.current = current;
  }
  const gone = (key: string) => setLeaving(rows => rows.filter(t => t.key !== key));
  const order = useRef<string[]>([]);

  const shown = useRef(false), activeKey = useRef<string | null>(null);
  const enter = shown.current && on && !reduced.matches && !document.hidden;

  const glide = useRef({ y: 0, stretch: null as Animation | null, sliding: false });
  const pending = useRef<{ key: string; timer: ReturnType<typeof setTimeout> | 0 } | null>(null);
  const move = (slide: boolean) => {
    const g = glider.current, state = glide.current;
    if (!g || !list) return;
    const key = pending.current?.key;
    const el = galleryRef.current ? null
      : (key && list.querySelector<HTMLElement>(`.rt[data-key="${CSS.escape(key)}"]:not(.leaving)`)) || list.querySelector<HTMLElement>('.rt.active:not(.leaving)');
    g.hidden = !el;
    if (!el) return;
    let y = el.offsetTop, collapsing = false;
    for (const l of list.querySelectorAll<HTMLElement>('.rt.leaving')) {
      if (l.offsetTop >= el.offsetTop) continue;
      y -= l.offsetHeight + (parseFloat(getComputedStyle(list).rowGap) || 0) + (parseFloat(getComputedStyle(l).marginBottom) || 0);
      collapsing = true;
    }
    if (lastInput === 'key' && !pending.current) slide = false;
    if ((slide || collapsing) && !reduced.matches && y !== state.y) {
      const from = state.stretch ? new DOMMatrix(getComputedStyle(g).transform).m42 : state.y;
      state.stretch?.cancel();
      state.sliding = true;
      const stretch = state.stretch = g.animate([{ transform: `translateY(${from}px)` }, { transform: `translateY(${y}px)` }],
        collapsing && !slide ? { duration: motionMs('--duration-medium1'), easing: motionToken('--easing-standard') }
          : { duration: motionMs('--duration-medium1'), easing: motionToken('--easing-spring') });
      stretch.finished.then(() => { state.stretch = null; state.sliding = false; }, () => {});
    } else if (state.stretch && !slide && !collapsing) { state.stretch.cancel(); state.stretch = null; state.sliding = false; }
    state.y = y;
    g.style.transform = `translateY(${y}px)`;
  };
  const galleryRef = useRef(gallery);
  galleryRef.current = gallery;
  const moveRef = useRef(move);
  moveRef.current = move;
  const clearPending = (back: boolean) => {
    const p = pending.current;
    if (!p) return;
    if (p.timer) clearTimeout(p.timer);
    pending.current = null;
    if (back) moveRef.current(true);
  };
  const onPress = (key: string, row: HTMLElement) => {
    if (row.classList.contains('active')) return;
    clearPending(false);
    pending.current = { key, timer: 0 };
    moveRef.current(true);
    const up = (e: PointerEvent) => {
      removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      const p = pending.current;
      if (!p || p.key !== key) return;
      if (e.type === 'pointercancel' || !row.contains(e.target as Node)) { clearPending(true); return; }
      p.timer = setTimeout(() => clearPending(true), 2000);
    };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
  useEffect(() => () => clearPending(false), []);
  const [observer] = useState(() => new ResizeObserver(() => { if (!listRef.current?.querySelector('.rt.leaving')) moveRef.current(glide.current.sliding); }));
  const observe = (el: HTMLElement | null, on: boolean) => { if (el) { if (on) observer.observe(el); else observer.unobserve(el); } };
  useEffect(() => () => observer.disconnect(), [observer]);
  useEffect(() => {
    if (!railEl || !list || !document.fonts) return;
    const relayout = () => layout(railEl, list, true);
    document.fonts.ready.then(relayout);
    document.fonts.addEventListener('loadingdone', relayout);
    return () => document.fonts.removeEventListener('loadingdone', relayout);
  }, [railEl, list]);
  useEffect(() => {
    if (!hosts) return;
    const { toggle, scrim, open, all } = hosts;
    setDrawer = (v: boolean) => { document.body.classList.toggle('rail-drawer', v); toggle.setAttribute('aria-expanded', String(v)); };
    const flip = () => setDrawer(!drawerOpen()), close = () => setDrawer(false);
    toggle.addEventListener('click', flip);
    scrim.addEventListener('click', close);
    open.addEventListener('click', close);
    all.addEventListener('click', close);
    narrow.addEventListener('change', close);
    return () => {
      toggle.removeEventListener('click', flip); scrim.removeEventListener('click', close);
      open.removeEventListener('click', close); all.removeEventListener('click', close); narrow.removeEventListener('change', close);
    };
  }, [hosts]);

  useLayoutEffect(() => {
    if (!tabs || !railEl || !list) return;
    railEl.hidden = !on;
    if (!on) closeRailDrawer();
    if (hosts) document.body.classList.toggle('rail-on', on);
    if (emptyEl) emptyEl.hidden = tabs.length > 0;
    layout(railEl, list);
    railTabs = tabs;
    const active = tabs.find(t => t.active);
    if (active && isShared(active.sourceSet)) showOnce(SHARED_ONCE, () => phrase('capsule.sharedOnce', { sourceSet: active.sourceSet }));
    else hideOnce(SHARED_ONCE);
    const key = active?.key ?? null;
    const moved = shown.current && on && key !== activeKey.current && activeKey.current !== null;
    if (moved) closeRailDrawer();
    const p = pending.current;
    const settled = !!p && (p.key === key || moved || !tabs.some(t => t.key === p.key));
    if (settled) clearPending(false);
    activeKey.current = key;
    shown.current = on;
    move(moved || settled);
  }, [tabs, screen, gallery, railEl, list, emptyEl]);
  useLayoutEffect(() => { moveRef.current(glide.current.sliding); }, [leaving.length]);

  const rows = current.map(t => ({ tab: t, leaving: false }));
  for (const t of leaving) {
    const prev = order.current.slice(0, Math.max(0, order.current.indexOf(t.key))).reverse().find(k => rows.some(r => r.tab.key === k));
    rows.splice(prev ? rows.findIndex(r => r.tab.key === prev) + 1 : 0, 0, { tab: t, leaving: true });
  }
  const drawn = rows.map(r => r.tab.key);
  useLayoutEffect(() => { order.current = drawn; });
  const body = <>
    <div className="rail-glider instant" id="railGlider" ref={glider} hidden />
    {rows.map(({ tab, leaving }) => <RailRow key={tab.key} tab={tab} leaving={leaving} enter={enter} onGone={gone} observe={observe} onPress={onPress} />)}
  </>;
  if (hosts) return <>{place(body, () => null)}<QuickOpenButton host={hosts.open} /></>;
  return <nav className="rail" id="rail" ref={setRail} aria-label={phrase('rail.title')}>
    <QuickOpenButton />
    <h4 className="rail-h">{phrase('rail.title')}</h4>
    {place(body, (ref, children) => <div className="rail-list" id="railList" ref={ref} role="tablist" aria-orientation="vertical">{children}</div>)}
    <p className="rail-empty" id="railEmpty" ref={setEmpty} hidden>{phrase('rail.empty')}</p>
  </nav>;
}
