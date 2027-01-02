import { useCallback, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useMessages } from '../../../shared/i18n/context';
import type { ViewerState } from '../../../entities/session';
import { placeCard } from '../model/card-place';
import { pointView, type CardBox, type CardModifier, type CardOrigin, type CardPreview, type CardRow, type CardTree, type PointCardData, type PointNode, type PointSay, type PointView } from '../view';

export type PointActions = {
  watchBlankClicks?(signal: AbortSignal): void;
  choose(path: string): void;
  cancel(): void;
  follow(chooser: HTMLElement): void | (() => void);
  pick(row: CardRow): void;
  peek(row: CardRow | null): void;
  jump(preview: CardPreview): void;
  close(): void;
};
const NO_ACTIONS: PointActions = { choose() {}, cancel() {}, follow() {}, pick() {}, peek() {}, jump() {}, close() {} };

const icon = (d: ReactNode) => <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const CLOSE = icon(<path d="M4 4l8 8M12 4l-8 8" />);
const JUMP = icon(<><rect x="2" y="3" width="12" height="10" rx="1.5" /><path d="M2.5 11.5L6 8l2.5 2.5 2-2 3 3" /><circle cx="10.5" cy="6" r="0.75" fill="currentColor" stroke="none" /></>);
const KIND = {
  width: icon(<path d="M2 8h12M4.5 5.5 2 8l2.5 2.5M11.5 5.5 14 8l-2.5 2.5" />),
  height: icon(<path d="M8 2v12M5.5 4.5 8 2l2.5 2.5M5.5 11.5 8 14l2.5-2.5" />),
  size: icon(<><path d="M2.5 6V2.5H6M10 13.5h3.5V10" /><path d="M2.5 2.5l11 11" /></>),
  padding: icon(<><rect x="2.5" y="2.5" width="11" height="11" rx="1.5" /><rect x="5.5" y="5.5" width="5" height="5" rx="0.5" strokeDasharray="1.5 1.5" /></>),
  click: icon(<path d="M5 2.5l7.5 4.8-3.4.9 2 3.4-1.6.9-2-3.4L5 11.5z" />),
  text: icon(<path d="M3.5 3.5h9M8 3.5v9M6 12.5h4" />),
  color: icon(<path d="M8 2.5S4 7 4 9.75a4 4 0 0 0 8 0C12 7 8 2.5 8 2.5z" />),
};

function displayPath(path: string) {
  return /^(?:[A-Za-z]:[\\/]|\\\\)/.test(path) ? path.replaceAll('\\', '/') : path;
}
function fileName(path: string) {
  const display = displayPath(path);
  return display.slice(display.lastIndexOf('/') + 1);
}
function refText(ref: string) {
  const m = /#L(\d+)$/.exec(ref);
  const path = ref.replace(/^@/, '').replace(/#L\d+$/, '');
  return m ? `${fileName(path)}:${m[1]}` : path;
}
function shortPath(path: string, root: string, fallback: string) {
  const display = displayPath(path);
  const prefix = root && display.startsWith(root) ? root : display.startsWith(fallback) ? fallback : '';
  const rel = prefix ? display.slice(prefix.length) : display;
  const src = rel.indexOf('/src/');
  return src > 0 ? rel.slice(0, src) + '/…/' + rel.slice(rel.lastIndexOf('/') + 1) : rel;
}
export function pointTitle(node: PointNode, say: PointSay) {
  const where = (node.uchain || node.chain || []).slice(-6).join(' › ');
  return (say.ref ? [say.ref, node.name, where] : [say.msg, where]).filter(Boolean).join('\n');
}

const GLYPH_RATIO: readonly [number, number] = [0.5, 3.2];
const NESTED_UPS = 2;
const size = (n: number) => String(Math.round(n * 10) / 10);
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const keepFocus = (e: MouseEvent) => { if (e.button === 0 && (e.target as Element).closest('button')) e.preventDefault(); };

function TreeRow({ row, here, actions, children }: { row: CardRow; here?: (row: HTMLDivElement | null) => void; actions: PointActions; children?: ReactNode }) {
  return <li className={`pc-node${here ? ' here' : ''}`} data-id={row.id}>
    <div className="pc-row" ref={here} onMouseEnter={() => actions.peek(row)} onMouseLeave={() => actions.peek(null)}>
      <button type="button" className="pc-pick" aria-current={here ? 'true' : undefined} onFocus={() => actions.peek(row)} onBlur={() => actions.peek(null)} onClick={() => actions.pick(row)}>{row.name}</button>
    </div>
    {children}
  </li>;
}

function centerRow(row: HTMLElement, smooth: boolean) {
  const panel = row.closest<HTMLElement>('.pc-scroll');
  if (!panel) return;
  const top = panel.scrollTop + row.getBoundingClientRect().top - panel.getBoundingClientRect().top - (panel.clientHeight - row.offsetHeight) / 2;
  panel.scrollTo({ top, behavior: smooth && !reduced() ? 'smooth' : 'auto' });
}

function Tree({ tree, actions }: { tree: CardTree; actions: PointActions }) {
  const { ups, here, before, after, downs } = tree;
  const current = useRef<HTMLDivElement | null>(null);
  const drawn = useRef(false);
  const select = useCallback((row: HTMLDivElement | null) => {
    current.current = row;
    if (row) { centerRow(row, drawn.current); drawn.current = true; }
  }, []);
  const settled = () => { if (current.current) centerRow(current.current, true); };
  const [previous, setPrevious] = useState(tree);
  const [ghost, setGhost] = useState<{ at: string; rows: CardRow[] } | null>(null);
  const [unfold, setUnfold] = useState(false);
  if (previous.here.id !== here.id) {
    const at = previous.here.id;
    const level = [...before, ...after, ...downs], shown = new Set([...ups, here, ...level].map(r => r.id));
    const rows = previous.downs.filter(d => !shown.has(d.id));
    setPrevious(tree);
    setUnfold(!downs.some(d => d.id === at));
    setGhost(rows.length && level.some(r => r.id === at) ? { at, rows } : null);
  }
  const leaving = (r: CardRow) => ghost?.at === r.id
    ? <div key={`fold-${r.id}`} className="pc-foldout" inert onAnimationEnd={e => { if (e.target === e.currentTarget) { setGhost(null); settled(); } }}>
        <ul className="pc-group">{ghost.rows.map(g => <TreeRow key={g.id} row={g} actions={actions} />)}</ul>
      </div>
    : undefined;
  const side = (r: CardRow) => <TreeRow key={r.id} row={r} actions={actions}>{leaving(r)}</TreeRow>;
  const leaves = downs.length ? <div key={`unfold-${here.id}`} className={unfold ? 'pc-unfold' : undefined} onAnimationEnd={e => { if (e.target === e.currentTarget) settled(); }}>
    <ul className="pc-group">{downs.map(side)}</ul>
  </div> : null;
  const level = <>{before.map(side)}<TreeRow key={here.id} row={here} here={select} actions={actions}>{leaves}</TreeRow>{after.map(side)}</>;
  const cut = Math.max(0, ups.length - NESTED_UPS);
  const nested = ups.slice(cut).reduceRight<ReactNode>((inner, r) => <TreeRow key={r.id} row={r} actions={actions}><ul className="pc-group">{inner}</ul></TreeRow>, level);
  return <ul className="pc-tree">{ups.slice(0, cut).map(r => <TreeRow key={r.id} row={r} actions={actions} />)}{nested}</ul>;
}

function CopyRescue({ say }: { say: PointSay }) {
  const { phrase } = useMessages();
  if (say.copied !== false) return null;
  if (!say.again) return <span className="pc-rescue off">{phrase('point.card.blocked')}</span>;
  return <button type="button" className="pc-rescue" data-tip={phrase('point.card.retry.title', { ref: say.ref ?? '' })} onClick={say.again}>{phrase('point.card.retry')}</button>;
}

const COMPOSE_MARK = <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.135.003a2.577 2.577 0 0 0-1.42.344L2.55 5.06a2.577 2.577 0 0 0-.953.967l3.957 2.17a1.765 1.765 0 0 1 .603-.588l4.951-2.86a1.761 1.761 0 0 1 1.76 0l4.951 2.86a1.753 1.753 0 0 1 .526.46l3.921-2.265a2.577 2.577 0 0 0-.816-.744L13.291.347a2.577 2.577 0 0 0-1.152-.34Zm-.145 4.912a1.36 1.36 0 0 0-.68.182L6.36 7.953a1.345 1.345 0 0 0-.454.435l1.92 1.055a1.05 1.05 0 0 1 .31-.275l3.34-1.928a1.054 1.054 0 0 1 1.051 0l3.336 1.928a1.066 1.066 0 0 1 .238.199l.018-.01-.002-.002 1.877-1.08a1.353 1.353 0 0 0-.373-.322l-4.95-2.86a1.357 1.357 0 0 0-.68-.178Zm10.432 1.149-3.92 2.26a1.757 1.757 0 0 1 .2.812v5.715c0 .627-.332 1.21-.88 1.528l-4.95 2.86a1.761 1.761 0 0 1-.64.214v4.524a2.577 2.577 0 0 0 1.059-.313l8.162-4.713a2.577 2.577 0 0 0 1.289-2.23V7.297a2.577 2.577 0 0 0-.318-1.228Zm-20.937.238a2.577 2.577 0 0 0-.227.99v9.43c0 .918.491 1.767 1.293 2.229l8.162 4.713a2.57 2.57 0 0 0 1.225.336v-4.531a1.761 1.761 0 0 1-.833-.235L6.156 16.38a1.765 1.765 0 0 1-.877-1.528V9.136a1.776 1.776 0 0 1 .131-.676Zm16.67 2.223-1.89 1.092a1.058 1.058 0 0 1 .124.46v3.856c0 .378-.2.72-.526.907l-3.336 1.93a1.04 1.04 0 0 1-.295.107v2.17c.152-.027.304-.078.44-.157l4.949-2.859a1.36 1.36 0 0 0 .68-1.18V9.136a1.36 1.36 0 0 0-.147-.607Zm-12.387.13a1.36 1.36 0 0 0-.088.481v5.715a1.36 1.36 0 0 0 .68 1.18l4.95 2.86c.194.112.412.166.627.177v-2.174a1.054 1.054 0 0 1-.46-.123L8.14 14.843a1.054 1.054 0 0 1-.532-.908v-3.853a.99.99 0 0 1 .077-.38l-.034-.013z" /></svg>;
const LIBRARY_MARK = icon(<><path d="M8 4.5C6.6 3.4 4.6 3 2.5 3.2v9.1c2.1-.2 4.1.2 5.5 1.3 1.4-1.1 3.4-1.5 5.5-1.3V3.2C11.4 3 9.4 3.4 8 4.5z" /><path d="M8 4.5v9" /></>);

function OriginChip({ origin }: { origin: CardOrigin }) {
  const { phrase } = useMessages();
  if (!origin) return null;
  if (origin === 'compose') return <span className="pc-chip compose" data-tip={phrase('point.card.compose.title')}>{COMPOSE_MARK}{phrase('point.card.compose')}</span>;
  if (origin === 'library') return <span className="pc-chip library" data-tip={phrase('point.card.library.title')}>{LIBRARY_MARK}{phrase('point.card.library')}</span>;
  return <span className="pc-chip module" data-tip={phrase('point.card.module.title', { module: origin.module })}>{origin.module}</span>;
}

function SizeRow({ box }: { box: CardBox }) {
  const raw = box.width > 0 && box.height > 0 ? box.width / box.height : 1;
  const ratio = Math.min(GLYPH_RATIO[1], Math.max(GLYPH_RATIO[0], raw));
  return <div className="pc-size">
    <div className="pc-glyph"><div className={`pc-shape${box.padded ? ' padded' : ''}`} style={{ '--ratio': ratio } as CSSProperties}>{box.padded && <i />}</div></div>
    <div className="pc-dims">{size(box.width)}<i>×</i>{size(box.height)}<span className="pc-unit">{box.unit}</span></div>
  </div>;
}

function modifierKind(m: CardModifier): keyof typeof KIND | null {
  if (m.sizes?.length) return m.sizes.length === 2 ? 'size' : m.sizes[0];
  if (m.color) return 'color';
  return ({ padding: 'padding', clickable: 'click', text: 'text' } as const)[m.name as 'padding' | 'clickable' | 'text'] ?? null;
}

function ModifierRows({ modifiers }: { modifiers: CardModifier[] }) {
  const { phrase } = useMessages();
  return <div className="pc-mods"><ol className="pc-scroll" tabIndex={0} aria-label={phrase('point.card.modifiers')}>{modifiers.map((m, i) => { const kind = modifierKind(m); return <li key={`${i}-${m.name}`}>
    {kind ? <span className="pc-kind" data-tip={phrase(`point.card.kind.${kind}`)} aria-label={phrase(`point.card.kind.${kind}`)}>{KIND[kind]}</span> : <span className="pc-kind" />}
    <span className="pc-mod-name">{m.name}</span>
    {(m.value || m.color) && <span className="pc-mod-value" data-tip={m.value}>{m.color && <i className="pc-swatch" style={{ background: m.color }} />}<span>{m.value}</span></span>}
  </li>; })}</ol></div>;
}

function PointHeader({ card, actions }: { card: PointCardData; actions: PointActions }) {
  const { phrase } = useMessages();
  const { node, say, previews, origin } = card;
  const jump = useRef<HTMLButtonElement>(null);
  const attachList = useCallback((list: HTMLUListElement | null) => {
    const button = jump.current;
    if (!button || !list) return;
    const fold = list.parentElement!;
    const setOpen = (open: boolean) => {
      button.setAttribute('aria-expanded', String(open));
      fold.toggleAttribute('data-open', open);
      fold.inert = !open;
    };
    const toggle = () => setOpen(fold.inert);
    setOpen(false);
    button.addEventListener('click', toggle);
    return () => {
      button.removeEventListener('click', toggle);
      button.removeAttribute('aria-expanded');
    };
  }, []);
  const where = say.file ? `${fileName(say.file)}:${node.lineNumber}` : say.ref ? refText(say.ref) : '';
  const many = previews.length > 1;
  const jumpLabel = many ? phrase('point.card.previews', { n: previews.length }) : previews[0] && phrase('point.card.jump', { name: previews[0].fn });
  return <>
    <header className="pc-head">
      <div className="pc-id pc-swap" key={node.id} data-tip={pointTitle(node, say)}>
        <span className="pc-nameline"><span className="pc-name">{node.name || node.fileName}</span><OriginChip origin={origin} /></span>
        {say.ref && <span className="pc-refline"><span className="pc-ref">{where}</span><CopyRescue say={say} /></span>}
      </div>
      {jumpLabel && <button type="button" className="pc-jump" data-tip={jumpLabel} aria-label={jumpLabel} ref={jump}
        onClick={many ? undefined : () => actions.jump(previews[0])}>{JUMP}{many && <span>{previews.length}</span>}</button>}
      <button type="button" className="pc-close" data-tip={phrase('point.card.close')} aria-label={phrase('point.card.close')} onClick={actions.close}>{CLOSE}</button>
    </header>
    {many && <div className="pc-fold"><ul className="pc-previews" key={node.id} ref={attachList}>{previews.map(p => <li key={`${p.file}#${p.fn}`}>
      <button type="button" className="pc-preview" data-tip={`${p.fn} — ${p.rel}`} onClick={() => actions.jump(p)}>{JUMP}<span>{p.fn}</span></button>
    </li>)}</ul></div>}
  </>;
}

export function PointCard({ card, actions = NO_ACTIONS }: { card: PointCardData; actions?: PointActions }) {
  const { phrase } = useMessages();
  const { node, say, box, tree, modifiers } = card;
  return <section className="point-card" aria-label={phrase('point.card.label')} onMouseDown={keepFocus}>
    <div className="pc-body">
      <PointHeader card={card} actions={actions} />
      {!say.ref && <p className="pc-msg">{say.msg}</p>}
      {tree && <div className="pc-panel pc-tree-panel"><div className="pc-scroll"><Tree tree={tree} actions={actions} /></div></div>}
      <div className="pc-panel pc-detail">
        <div className="pc-detail-in pc-swap" key={node.id}>
          <SizeRow box={box} />
          {modifiers && modifiers.length > 0 && <ModifierRows modifiers={modifiers} />}
        </div>
      </div>
    </div>
  </section>;
}

const px = (el: Element, name: string) => parseFloat(getComputedStyle(el).getPropertyValue(name)) || 0;
const visibleRect = (id: string) => { const el = document.getElementById(id); return el && !el.hidden && el.offsetWidth ? el.getBoundingClientRect() : null; };

function attachPointFocus(element: HTMLElement) {
  const events = new AbortController();
  const { signal } = events;
  let from: HTMLElement | null = null, byKey = false;
  element.addEventListener('focusin', e => {
    const prior = e.relatedTarget;
    if (!(prior instanceof HTMLElement) || element.contains(prior) || prior.closest('.chooser')) return;
    from = prior;
    byKey = false;
  }, { signal });
  element.addEventListener('keydown', e => {
    byKey = e.key === 'Escape' || ((e.key === 'Enter' || e.key === ' ') && (e.target as Element).matches('.pc-close, .cancel, .opt'));
  }, { signal });
  element.addEventListener('pointerdown', () => { byKey = false; }, { signal });
  return () => {
    events.abort();
    if (!byKey || !from || !element.contains(document.activeElement)) return;
    const previous = from;
    queueMicrotask(() => {
      if (element.getAttribute('aria-hidden') !== 'true' || !previous.isConnected) return;
      if (document.activeElement !== document.body && !element.contains(document.activeElement)) return;
      if (!previous.closest('[inert], [hidden], [aria-hidden="true"]')) previous.focus({ preventScroll: true });
    });
  };
}

function watchCardSize(el: HTMLElement) {
  const body = el.querySelector<HTMLElement>('.pc-body')!;
  const update = () => el.style.setProperty('--h', body.offsetHeight + 'px');
  let wait = 0;
  const measure = () => {
    const moving = body.getAnimations({ subtree: true }).filter(a => a.playState === 'running' && a instanceof CSSTransition && a.transitionProperty === 'grid-template-rows');
    const n = ++wait;
    if (moving.length) { Promise.all(moving.map(a => a.finished.catch(() => {}))).then(() => { if (n === wait) update(); }); return; }
    update();
  };
  const watch = new ResizeObserver(measure);
  watch.observe(body);
  update();
  return () => { wait = -1; watch.disconnect(); };
}

function trackPointCard(el: HTMLElement, { host, anchor }: Pick<PointView, 'host' | 'anchor'>) {
  const space = { gap: px(el, '--space-16'), edge: px(el, '--space-8') };
  let frame = 0, last = '';
  const follow = () => {
    const s = anchor.rect(), h = host.getBoundingClientRect();
    let next = 'hidden';
    if (s && s.width) {
      const rail = visibleRect('rail'), dock = visibleRect('zoomCtl');
      const bottom = dock && dock.top > innerHeight / 2 ? dock.top : Infinity;
      const room = { left: Math.max(0, (rail?.right ?? 0) - h.left), right: Math.min(host.clientWidth, innerWidth - h.left), bottom: bottom - h.top };
      const spot = placeCard({ room, shot: { left: s.left - h.left, top: s.top - h.top, width: s.width, height: s.height }, card: { width: el.offsetWidth, height: el.offsetHeight }, space });
      next = `${Math.round(spot.left)},${Math.round(spot.top)},${spot.left < s.left - h.left ? 'left' : 'right'}`;
    }
    if (next !== last) {
      last = next;
      if (next === 'hidden') el.style.visibility = 'hidden';
      else { const [l, t, side] = next.split(','); el.style.left = l + 'px'; el.style.top = t + 'px'; el.dataset.side = side; el.style.visibility = ''; }
    }
    frame = requestAnimationFrame(follow);
  };
  follow();
  const ready = requestAnimationFrame(() => { el.dataset.placed = 'true'; });
  return () => { cancelAnimationFrame(frame); cancelAnimationFrame(ready); };
}

function PointCardFloat({ shown, leaving, onLeft, actions }: {
  shown: PointView; leaving: boolean; onLeft(value: null): void; actions?: PointActions;
}) {
  const { host, anchor, card } = shown;
  const watch = actions?.watchBlankClicks;
  const attach = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const stopTracking = trackPointCard(el, { host, anchor });
    const stopSizing = watchCardSize(el);
    const events = new AbortController();
    const { signal } = events;
    if (leaving) {
      const fade = el.getAnimations().find(a => a instanceof CSSTransition && a.transitionProperty === 'opacity');
      (fade?.finished ?? Promise.resolve()).catch(() => {}).then(() => { if (!signal.aborted) onLeft(null); });
    } else {
      watch?.(signal);
      signal.addEventListener('abort', attachPointFocus(el));
    }
    return () => { events.abort(); stopTracking(); stopSizing(); };
  }, [host, anchor, leaving, onLeft, watch]);
  return <div ref={attach} className="pc-float" data-leaving={leaving || undefined} inert={leaving} aria-hidden={leaving || undefined}>
    <PointCard card={card} actions={actions} />
  </div>;
}

export function PointCardLayer({ shown, actions }: { shown: PointView | null; actions?: PointActions }) {
  const [last, setLast] = useState(shown);
  if (shown && shown !== last) setLast(shown);
  const visible = shown ?? last;
  if (!visible) return null;
  return createPortal(<PointCardFloat key={visible.anchor.id} shown={visible} leaving={!shown} onLeft={setLast} actions={actions} />, visible.host);
}

export function PointOverlay({ actions }: { actions?: PointActions }) {
  const { shown } = useSyncExternalStore(pointView.subscribe, pointView.get);
  return <PointCardLayer shown={shown} actions={actions} />;
}

export function ChoicePopover({ choice, repo, actions = NO_ACTIONS }: { choice: ViewerState['choice'] | null; repo?: string | null; actions?: PointActions }) {
  const { phrase } = useMessages();
  const [last, setLast] = useState(choice);
  if (choice && choice !== last) setLast(choice);
  const shown = choice ?? last;
  const attach = useCallback((title: HTMLHeadingElement | null) => {
    if (!title) return;
    const element = title.parentElement!;
    element.inert = false;
    element.classList.add('on');
    element.setAttribute('aria-hidden', 'false');
    const stop = actions.follow(element);
    const restore = attachPointFocus(element);
    return () => {
      stop?.();
      restore();
      element.inert = true;
      element.classList.remove('on');
      element.setAttribute('aria-hidden', 'true');
      if (element.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    };
  }, [actions]);
  const root = shown?.repoRoot ? displayPath(shown.repoRoot) + '/' : '';
  const fallback = shown && repo ? displayPath(repo) + '/' : '';
  const body = shown && <>
    <h2 ref={choice ? attach : null}>{phrase('choose.title', { file: shown.fileName, n: shown.candidates.length })}</h2>
    <p>{phrase('choose.sub')}</p>
    {shown.candidates.map(p => <button type="button" className="opt" data-tip={p} key={p} onClick={() => actions.choose(p)}>
      {shortPath(p, root, fallback)}
    </button>)}
    <button type="button" className="cancel" onClick={actions.cancel}>{phrase('choose.cancel')}</button>
  </>;
  return createPortal(<div className="chooser" id="chooser" role="dialog" aria-label={phrase('choose.label')} aria-hidden="true" onMouseDown={event => {
    if (event.button === 0 && (event.target as Element).closest('button')) event.preventDefault();
  }}>{body}</div>, document.body);
}
