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

// 뷰어 탭(D-54) — 왼쪽 레일의 열린 파일 줄(D-98). 파일 보드가 있으면 하나여도 이 줄이 파일명을 말한다(H4). 열기 · 옮기기 · 닫기는 데몬이 정하고 여기는 그리고 의도만 보낸다.
// 지금 파일은 글자가 아니라 그 아래 떠 있는 바탕(glider)이 가리키고, 옮기면 바탕이 미끄러진다.
type Tab = ViewerState['tabs'][number];
const SHARED_ONCE = 'prevue.sharedOnce';
const isShared = (sourceSet: string | null | undefined) => Boolean(sourceSet && !sourceSet.startsWith('android'));
const NONE: Tab[] = [];

// 바탕은 키보드로 옮기면 바로 가고 손으로 옮기면 미끄러진다 — 키를 연타하는 동안 바탕이 뒤따라오면 눈이 지금 줄을 놓친다.
let lastInput: 'key' | 'pointer' = 'pointer';
addEventListener('keydown', () => { lastInput = 'key'; }, true);
addEventListener('pointerdown', () => { lastInput = 'pointer'; }, true);

// 좁은 창(≤640px)의 서랍 — 레일이 보드를 밀지 않고 왼쪽 위 떠 있는 단추로 떠오른다. 폭은 넓은 창과 같아 아래 줄임 규칙이 그대로다.
// 지금 파일이 바뀌면(줄 · 빠른 열기 · 단축키 어느 길이든) · 파일 열기 · 덮개 · Esc · 창을 넓히면 닫힌다.
const narrow = matchMedia('(max-width: 640px)');
let setDrawer = (_open: boolean) => {};
const drawerOpen = () => document.body.classList.contains('rail-drawer');
export const closeRailDrawer = () => { if (!drawerOpen()) return false; setDrawer(false); return true; };

// 단축키(⇧← ⇧→ · 1~9)가 보는 것은 마지막으로 그린 레일이다.
let railTabs: Tab[] = [];
/** `⇧←` `⇧→` — 이웃 탭. 끝에서 멈춘다(돌지 않는다). */
export function stepTab(d: number) {
  const i = railTabs.findIndex(t => t.active);
  const t = railTabs[Math.max(0, Math.min(railTabs.length - 1, i + d))];
  if (t) { if (t.active) closeGallery(); else post('/viewer/tab', { key: t.key }); }
}
/** `1`~`9` — 그 번째 탭. */
export function jumpTab(n: number) {
  const t = railTabs[n - 1];
  if (t) { if (t.active) closeGallery(); else post('/viewer/tab', { key: t.key }); }
}
export const tabCount = () => railTabs.length;

// 레일의 줄임 — 폭은 레일이 정하고(--rail-size, 좁은 창의 서랍도 같다) 줄마다 같다. 이름이 먼저다: 모듈 · 함수 표시는 이름이 남긴 칸을 갖되 MOD_MIN 까지는 지키고
// 끝을 자른다. 이름은 남은 칸에서 꼬리를 남기고 가운데를 줄인다. 이름 · 표시 · 칸이 그대로인 줄은 건너뛴다.
// 이름 칸(.rt-name)의 글자와 표시 칸의 max-width 는 잰 뒤에만 정해지므로 React 가 아니라 여기서 쓴다.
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
  // 모듈 칸을 0 으로 접고 재면 이름 칸 + 간격이 둘이 나눌 폭이다 — 읽기를 한 번에 몰아 줄마다 레이아웃을 다시 하지 않는다.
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
    // 브라우저 검사가 레일 줄을 값으로 읽는다(tests/viewer/quickopen.mjs).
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
    // 탭이 뒤에 있으면 전환이 멈춘다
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
    // 가운데 단추로 닫기 — 브라우저 탭과 같은 손버릇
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
  // 작업 공간(D-57 · D-99)에서는 레일이 접힌다 — 헤더가 한 줄 내비게이션 바가 되고, 돌아갈 탭은 뒤로 버튼이 이름으로 갖는다.
  const on = screen !== 'focus';

  // 닫힌 줄은 제자리에서 접히는 동안 남는다.
  // 상태마다 새 배열이 오므로 줄이 실제로 빠지거나 돌아왔을 때만 다시 그린다.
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

  // 접고 펴는 것은 단번에 한다 — 화면 전환이 새 화면을 찍는 순간 레이아웃이 끝나 있어야 커지는 그림의 목적지가 움직이지 않는다.
  const shown = useRef(false), activeKey = useRef<string | null>(null);
  const enter = shown.current && on && !reduced.matches && !document.hidden;

  // 바탕은 화면에 보이는 자리에서 다시 겨눈다 — 직전 목표에서 출발하면 미끄러지는 중에 다시 겨눌 때마다 건너뛴다.
  // 누르는 순간(pending) 먼저 그 줄로 가고, 데몬 왕복은 기다리지 않는다.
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
    // 접히는 줄 위의 자리는 접힌 뒤의 자리로 한 번 겨눈다 — 접히는 동안 매 프레임 따라가며 레이아웃을 읽지 않는다.
    let y = el.offsetTop, collapsing = false;
    for (const l of list.querySelectorAll<HTMLElement>('.rt.leaving')) {
      if (l.offsetTop >= el.offsetTop) continue;
      y -= l.offsetHeight + (parseFloat(getComputedStyle(list).rowGap) || 0) + (parseFloat(getComputedStyle(l).marginBottom) || 0);
      collapsing = true;
    }
    if (lastInput === 'key' && !pending.current) slide = false;
    // 위 줄이 접히면 지금 줄과 같은 곡선으로 함께 올라간다(.rt.leaving 의 전환).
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
  // 밖에서 떼거나 데몬이 답하지 않으면 바탕을 지금 줄로 되돌린다.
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
  // 줄이 열리는 동안 바탕이 따라간다. 접히는 줄이 있으면 따라가지 않는다 — 최종 자리를 이미 겨눴다.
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
    // 다른 파일로 옮기면 걷는다 — 안내가 지금 보지 않는 소스 세트를 말하지 않게.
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
  // 그리다 버린 렌더(위의 setLeaving)의 순서로 덮지 않게 커밋한 뒤에 적는다 — 덮으면 떠나는 줄이 맨 위로 옮겨 접힌다.
  useLayoutEffect(() => { order.current = drawn; });
  const body = <>
    <div className="rail-glider instant" id="railGlider" ref={glider} hidden />
    {/* enter 는 처음 그려지는 줄만 읽는다 — 이미 있는 줄은 그대로다. */}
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
