import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { boardMarks, clearTrees, onRelayout, setCursor, subscribeBoard, syncBoard, type BoardMarks } from '../runtime/board';
import { swapImage } from '../runtime/motion';
import { useHost } from '../host';
import { useMessages, type Messages } from '../messages';
import type { Board, Card } from '../state';
import type { CardParts } from '../workspace/point';
import { capOf, clipped, COL_MIN, commonSize, HEIGHT_CAP, layoutRows, specKey, trimGroupName } from './board-scale';
import { Alert } from './GalleryParts';

type Group = Board['groups'][number];
type Spec = Card['specs'][number];
export type BoardActions = {
  open(index: number): void;
  point(index: number, parts: CardParts, signal: AbortSignal): void;
};
export type BoardHosts = { view: HTMLElement; cards: HTMLElement };

const NO_MARKS: BoardMarks = { cursor: null, returned: null };
const cardIn = (b: Board, i: number | null) => b.groups.flatMap(g => g.cards).find(c => c.index === i);

const PH_W = 360, PH_H = 640, PH_MIN_H = 120;

const seenDp = new Map<string, [number, number]>();
function dimsOf(file: string, g: Group): Array<[number, number]> {
  const own = g.cards.map(c => {
    const k = file + '|' + c.previewId, seen = seenDp.get(k);
    if (c.widthDp && c.heightDp) seenDp.set(k, [c.widthDp, c.heightDp]);
    return [c.widthDp || seen?.[0], c.heightDp || seen?.[1]] as const;
  });
  const sib = own.filter(([w, h]) => w && h).sort((a, b) => b[0]! - a[0]!)[0];
  return own.map(([w, h], i) => {
    const lend = g.cards[i].failure && sib;
    return [w || (lend ? sib[0]! : PH_W), h || (lend ? sib[1]! : PH_H)];
  });
}

function layoutGroups(cards: HTMLElement, b: Board, phrase: Messages['phrase']) {
  const W = Math.floor(cards.getBoundingClientRect().width) || cards.clientWidth;
  if (!W) return 0;
  const els = cards.querySelectorAll<HTMLElement>(':scope > .group');
  const inner = els[0]?.querySelector('.board');
  const rowGap = parseFloat(getComputedStyle(cards).columnGap) || 40;
  const gap = (inner && parseFloat(getComputedStyle(inner).columnGap)) || 24;
  const allDims = b.groups.map(g => dimsOf(b.file, g));
  const layouts = layoutRows(
    allDims.map(dims => ({ ws: dims.map(x => x[0]), cap: capOf(dims.map(x => x[1])) })),
    W,
    rowGap,
    gap,
  );
  b.groups.forEach((g, gi) => {
    const d = els[gi];
    if (!d) return;
    const dims = allDims[gi];
    const { s, w, wrap } = layouts[gi];
    d.style.width = wrap ? '100%' : w + 'px';
    d.querySelector('.board')!.classList.toggle('spill', wrap);
    const gn = d.querySelector<HTMLElement>('.gn')!, guess = g.cards.some(c => c.dpGuess);
    gn.dataset.tip = g.name + '\n' + (guess ? '≈' : '') + Math.round(s * 100) + '% — ' + phrase('zoom.tip.real')
      + (guess ? '\n' + phrase('board.scale.guess') : '');
    g.cards.forEach((c, i) => {
      const el = cards.querySelector<HTMLElement>(`.card[data-i="${c.index}"]`);
      if (!el) return;
      const [dw, dh] = dims[i], col = Math.max(dw * s, COL_MIN), clip = clipped(dh, s);
      el.style.width = col + 'px';
      el.querySelector('.cstage')!.classList.toggle('clip', clip);
      const img = el.querySelector<HTMLElement>('.cstage img')!;
      img.style.width = dw * s + 'px'; img.style.aspectRatio = `auto ${dw} / ${dh}`;
      const ph = el.querySelector<HTMLElement>('.ph')!, h = clip ? HEIGHT_CAP : Math.max(PH_MIN_H, dh * s);
      ph.style.width = col + 'px'; ph.style.height = h + 'px';
    });
  });
  return W;
}

const glyph = (d: ReactNode) => <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round">{d}</svg>;
const PHONE = <><rect x="3.25" y="1.25" width="5.5" height="9.5" rx="1.2" /><path d="M5.25 9h1.5" /></>;
const GLYPH: Record<string, ReactNode> = {
  portrait: glyph(PHONE),
  landscape: glyph(<rect x="1.25" y="3" width="9.5" height="6" rx="1.2" />),
  device: glyph(PHONE),
  dark: glyph(<path d="M9.9 7.6A4.25 4.25 0 0 1 4.4 2.1a4.25 4.25 0 1 0 5.5 5.5Z" />),
  font: <span className="aa">Aa</span>,
  locale: glyph(<><circle cx="6" cy="6" r="4.75" /><path d="M1.25 6h9.5M6 1.25c1.4 1.4 2 3 2 4.75s-.6 3.35-2 4.75M6 1.25C4.6 2.65 4 4.25 4 6s.6 3.35 2 4.75" /></>),
  api: glyph(<path d="M3.5 2.5 1.25 6 3.5 9.5M8.5 2.5 10.75 6 8.5 9.5" />),
  systemUi: glyph(<><rect x="3.25" y="1.25" width="5.5" height="9.5" rx="1.2" /><path d="M3.5 3.25h5" /></>),
};
const GO = <svg viewBox="0 0 16 16" fill="currentColor"><path d="M5.5 3.6v8.8a.8.8 0 0 0 1.2.68l7-4.4a.8.8 0 0 0 0-1.36l-7-4.4a.8.8 0 0 0-1.2.68z" /></svg>;

function Specs({ specs, dim }: { specs: Spec[]; dim?: string | null }) {
  const { daemonText } = useMessages();
  return <>{specs.map((sp, i) => {
    const text = daemonText(sp.text);
    const [w, h] = sp.kind === 'size' ? text.split('×').map(Number) : [];
    const g = sp.kind === 'size' ? (w > h ? 'landscape' : 'portrait') : sp.kind;
    return <span className={dim && specKey(sp) === dim ? 'spec dim' : 'spec'} key={i}>{GLYPH[g] ?? null}<span>{text}{sp.kind === 'size' && <span className="unit">dp</span>}</span></span>;
  })}</>;
}

function Copy({ text }: { text: string }) {
  const { phrase } = useMessages();
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return <button className="copy" type="button" aria-label={phrase(done ? 'card.copied' : 'card.copyError')} onClick={() => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setDone(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(false), 1500);
  }}>
    <span className="copy-l">
      <span aria-hidden="true" data-on={!done || undefined}>{phrase('card.copyError')}</span>
      <span aria-hidden="true" data-on={done || undefined}>{phrase('card.copied')}</span>
    </span>
    <span className="sr-only" aria-live="polite">{done ? phrase('card.copied') : ''}</span>
  </button>;
}

export const PreviewCard = memo(function PreviewCard({ card: c, fn, specs = c.specs, common = null, cursor = false, returned = false, actions }: {
  card: Card;
  fn: string;
  specs?: Spec[];
  common?: string | null;
  cursor?: boolean;
  returned?: boolean;
  actions?: BoardActions;
}) {
  const { phrase, daemonText } = useMessages();
  const stage = useRef<HTMLDivElement>(null), img = useRef<HTMLImageElement>(null);
  const box = useRef<HTMLDivElement>(null), pick = useRef<HTMLDivElement>(null), marks = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  const ok = !!(c.ok && c.imageUrl);

  useLayoutEffect(() => {
    if (!actions) return;
    const abort = new AbortController();
    actions.point(c.index, { stage: stage.current!, img: img.current!, box: box.current!, pick: pick.current!, marks: marks.current! }, abort.signal);
    return () => abort.abort();
  }, [actions, c.index]);

  useLayoutEffect(() => {
    const image = img.current!;
    if (ok) {
      if (image.dataset.url !== c.imageUrl) {
        const hadImage = !!(image.getAttribute('src') && !image.hidden && image.naturalWidth);
        swapImage(image, c.imageUrl!);
        box.current!.classList.remove('on');
        pick.current!.hidden = true;
        if (!hadImage) {
          if (image.complete && image.naturalWidth) {
            image.style.transition = 'none';
            setShown(true);
            requestAnimationFrame(() => { image.style.transition = ''; });
          } else {
            setShown(false);
          }
        }
      } else if (image.complete && image.naturalWidth) {
        setShown(true);
      }
      image.hidden = false;
    } else {
      image.hidden = true;
      setShown(false);
    }
  }, [ok, c.imageUrl]);

  const failure = !ok && c.failure ? daemonText(c.failure) : null;
  const dot = c.isFocus && !cursor;
  return <article data-i={c.index} data-fn={fn}
    className={['card', c.isFocus && 'focus', c.stale && 'stale', cursor && 'cursor', returned && 'returned'].filter(Boolean).join(' ')}>
    <div className="cstage" ref={stage}>
      <img alt="" hidden ref={img} className={shown ? 'in' : undefined} onLoad={() => setShown(true)} />
      <div className="marks" aria-hidden="true" ref={marks} /><div className="box" ref={box} /><div className="box pick" hidden ref={pick} />
      <div className={failure ? 'ph bad' : 'ph'} hidden={ok} data-tip={failure ?? ''}>
        {failure ? <><Alert /><span className="t">{phrase('gallery.failed')}</span><span className="why">{failure}</span><Copy text={failure} /></> : <span>{phrase('card.waiting')}</span>}
      </div>
    </div>
    <div className="cap">
      <div className="cap1">
        {dot && <i className="dot" />}
        {c.label
          ? <span className="fn" data-tip={c.label + '\n' + c.title}>{c.label}</span>
          : <span className="specs lead" data-tip={c.title}><Specs specs={specs} dim={common} /></span>}
        {c.stale && <span className="old" data-tip={phrase('gallery.stale.why')}>{phrase('gallery.stale')}</span>}
        <button className="go" type="button" data-tip={phrase('card.go.tip')} onClick={() => { setCursor(c.index); actions?.open(c.index); }}>{GO}<span className="go-t">{phrase('card.go')}</span></button>
      </div>
      {c.label && specs.length > 0 && <span className="specs" data-tip={c.args}><Specs specs={specs} dim={common} /></span>}
    </div>
  </article>;
});

export function PreviewGroup({ group, common = null, marks = NO_MARKS, actions }: { group: Group; common?: string | null; marks?: BoardMarks; actions?: BoardActions }) {
  const { phrase } = useMessages();
  const n = group.cards.length, single = n === 1;
  const shared = useMemo(
    () => single ? [] : group.cards[0].specs.filter(sp => group.cards.every(c => c.specs.some(o => specKey(o) === specKey(sp)))),
    [group.cards, single],
  );
  const sharedKeys = useMemo(() => new Set(shared.map(specKey)), [shared]);
  return <section className="group" data-fn={group.name}>
    <div className="ghead">
      <span className="gn" data-tip={group.name}>{trimGroupName(group.name)}</span>
      <span className="m">
        {!single && <span>{phrase('board.count', { n })}</span>}
        {!single && shared.length > 0 && <Specs specs={shared} />}
        {group.failed > 0 && <span className="bad">{phrase('board.failed', { n: group.failed })}</span>}
      </span>
    </div>
    <div className="gbody"><div className="board">{group.cards.map(c => {
      const diff = single ? c.specs : c.specs.filter(sp => !sharedKeys.has(specKey(sp)));
      return <PreviewCard key={c.index} card={c} fn={group.name} specs={diff} common={common} cursor={marks.cursor === c.index} returned={marks.returned === c.index} actions={actions} />;
    })}</div></div>
  </section>;
}

export function PreviewBoard({ board, screen, hosts, actions }: {
  board: Board | null;
  screen: string | null;
  hosts?: BoardHosts;
  actions?: BoardActions;
}) {
  const { phrase } = useMessages();
  const { element: cards, place } = useHost(hosts?.cards);
  const [view, setView] = useState<HTMLElement | null>(null);
  const viewEl = hosts?.view ?? view;
  const marks = useSyncExternalStore(subscribeBoard, boardMarks);

  const rest = useRef<{ board: Board | null; live: string | null }>({ board: null, live: null });
  const shown = useMemo(() => {
    const r = rest.current;
    if (screen === 'focus' && board) { r.live = cardIn(board, board.focus)?.imageUrl ?? null; return r.board; }
    const current = board && cardIn(board, board.focus);
    if (board && r.board?.file === board.file && r.live && current?.imageUrl === r.live) return { ...r.board, focus: board.focus };
    r.board = board; r.live = null;
    return board;
  }, [board, screen]);
  const key = shown ? shown.file + '|' + shown.groups.map(g => g.cards.map(c => c.previewId).join(',')).join('|') : '';
  useLayoutEffect(() => { clearTrees(); }, [key]);

  const latest = useRef(shown), words = useRef(phrase), laid = useRef(0);
  latest.current = shown; words.current = phrase;
  useLayoutEffect(() => {
    if (!viewEl) return;
    if (screen !== null) viewEl.hidden = screen !== 'board';
    if (screen === 'focus') return;
    syncBoard(shown);
    if (shown && cards) laid.current = layoutGroups(cards, shown, phrase) || laid.current;
  }, [shown, screen, viewEl, cards]);

  useEffect(() => {
    if (!cards) return;
    const relayout = () => { if (latest.current) laid.current = layoutGroups(cards, latest.current, words.current) || laid.current; };
    const observer = new ResizeObserver(() => {
      const W = Math.floor(cards.getBoundingClientRect().width) || cards.clientWidth;
      if (W && W !== laid.current) relayout();
    });
    observer.observe(cards);
    onRelayout(relayout);
    return () => { observer.disconnect(); onRelayout(() => {}); };
  }, [cards]);

  const common = useMemo(() => shown ? commonSize(shown.groups) : null, [shown]);
  const body = shown && <Fragment key={key}>{shown.groups.map((g, gi) => <PreviewGroup key={gi} group={g} common={common} marks={marks} actions={actions} />)}</Fragment>;
  if (hosts) return place(body, () => null);
  return <section id="boardView" ref={setView}>
    {place(body, (ref, children) => <div className="board" id="cards" ref={ref}>{children}</div>)}
  </section>;
}
