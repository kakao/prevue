import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { fetchGalleryCard, post } from '../runtime/api';
import { flash } from '../runtime/capsule';
import { store } from '../runtime/store';
import { useHost } from '../host';
import { AllIcon } from './FileIcon';
import { useMessages, type Messages } from '../messages';
import type { PreviewFile } from '../match';
import { activeKey, type ViewerState } from '../state';
import { moduleOf } from '../module-name';
import { byChanged, cachedView, cardKey, commonHead, groupsOf, majorityModule, moduleShown, packageOf, previewNames, stale as isStale, stemOf, titleOf } from '../gallery/cards';
import { createCardQueue, type CardImage, type CardQueue, type CardView } from '../gallery/queue';
import { closeGallery, closeSheet, currentLayer, galleryShown, loadFiles, markShown, openGallery, openSheet, sheetClosed, useLayer } from '../gallery/layer';
import { GallerySheet } from './GallerySheet';
import { fit, fontOf, measure } from './fit';

const queue = createCardQueue(fetchGalleryCard);

type Watch = { add(el: Element, cb: (on: boolean) => void): () => void };
function watcher(rootMargin: string): () => Watch {
  let w: Watch | null = null;
  return () => w ??= (() => {
    const cbs = new Map<Element, (on: boolean) => void>();
    const io = new IntersectionObserver(es => { for (const e of es) cbs.get(e.target)?.(e.isIntersecting); }, { rootMargin });
    return { add(el, cb) { cbs.set(el, cb); io.observe(el); return () => { cbs.delete(el); io.unobserve(el); }; } };
  })();
}
const inView = watcher('0px');
const nearView = watcher('200% 0px');

const Alert = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5l6 10.5H2z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" /><path d="M8 6.5v3M8 11.2v.1" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>;

function useRemeasure(ref: RefObject<HTMLElement | null>, apply: (el: HTMLElement) => void, deps: unknown[]) {
  useLayoutEffect(() => {
    const el = ref.current!;
    const run = () => { if (el.clientWidth) apply(el); };
    run();
    const ro = new ResizeObserver(run);
    ro.observe(el);
    document.fonts?.addEventListener('loadingdone', run);
    return () => { ro.disconnect(); document.fonts?.removeEventListener('loadingdone', run); };
  }, deps);
}

function FileName({ title, file }: { title: string; file: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);
  useRemeasure(ref, el => setClipped(el.scrollWidth > el.clientWidth), [title]);
  return <span ref={ref} className="gcard-file" data-tip={clipped || title !== file ? file : undefined}>{title}</span>;
}

function Names({ names }: { names: string[] }) {
  const ref = useRef<HTMLSpanElement>(null);
  const all = names.join(', ');
  const [shownText, setShown] = useState(all);
  useRemeasure(ref, el => {
    const room = el.clientWidth, font = fontOf(el);
    for (let k = names.length; k >= 1; k--) {
      const s = names.slice(0, k).join(', ') + (k < names.length ? ` +${names.length - k}` : '');
      if (measure(s, font) <= room) { setShown(s); return; }
    }
    const more = names.length > 1 ? ` +${names.length - 1}` : '';
    setShown(fit(names[0], room - measure(more, font), font) + more);
  }, [all]);
  return <span ref={ref} className="gcard-fns" data-tip={shownText === all ? undefined : all}>{shownText}</span>;
}

export type CardText = { title: string; file: string; names: string[]; mod: string; pkg: string | null };

const NO_GHOSTS: Array<CardImage | null> = [];

export const GalleryCard = memo(function GalleryCard({ text, view, stale = false, near = true, shown = true, onOpen, onLost }: {
  text: CardText; view: CardView; stale?: boolean; near?: boolean; shown?: boolean; onOpen?: () => void; onLost?: () => void;
}) {
  const ghosts = view.status === 'done' ? [view.front[1]?.image ?? null, view.front[2]?.image ?? null] : NO_GHOSTS;
  const { phrase, daemonText } = useMessages();
  const state = view.status === 'done' ? 'done' : view.status === 'error' ? 'failed' : 'loading';
  const [settled, setSettled] = useState(false);
  const ready = view.status === 'error' || (view.status === 'done' && settled);
  const [waited, setWaited] = useState(false);
  if (shown && !ready && !waited) setWaited(true);
  if (!shown && waited) setWaited(false);
  const tall = view.status !== 'done' || view.image.w <= view.image.h;
  const sheets = view.status === 'done' ? view.sheets : 0;
  const why = view.status === 'error' ? daemonText(view.failure) : '';
  return <article className="gcard" data-state={state} data-stale={stale || undefined} aria-busy={state === 'loading'}>
    <button className="gcard-hit" type="button" aria-haspopup="dialog" onClick={onOpen}>
      <span className="gcard-cover" data-veil={waited ? (ready ? 'clear' : 'wait') : undefined}
        onAnimationEnd={e => { if (ready && e.animationName === 'gveil-in') setWaited(false); }}>
        {view.status === 'error'
          ? <span className="gcard-fail"><Alert /><span className="gcard-fail-t">{phrase('gallery.failed')}</span>
              {why && <span className="gcard-fail-why">{why}</span>}</span>
          : view.status === 'done' && <span className="gcard-stack" data-o={tall ? 'tall' : 'wide'}>
              {(['r', 'l'] as const).slice(0, ghosts.filter(Boolean).length).map(g => {
                const img = shown ? ghosts[g === 'r' ? 0 : 1] : null;
                return <span key={g} className="gcard-ghost" data-g={g}>{img && <img src={img.url} width={img.w} height={img.h} alt="" decoding="async" />}</span>;
              })}
              <span className="gcard-shot">{near && <img src={view.image.url} width={view.image.w} height={view.image.h} alt="" decoding="async"
                onLoad={e => { e.currentTarget.classList.add('in'); setSettled(true); }}
                onError={() => { setSettled(true); onLost?.(); }} />}</span>
            </span>}
      </span>
      <span className="gcard-body">
        <span className="gcard-head">
          <FileName title={text.title} file={text.file} />
          {sheets > 1 && <span className="gcard-n">{phrase('board.count', { n: sheets })}</span>}
          {stale && <span className="gcard-old" data-tip={phrase('gallery.stale.why')}>{phrase('gallery.stale')}</span>}
        </span>
        {text.names.length > 0 && <Names names={text.names} />}
        {text.pkg != null && <span className="gcard-loc">{text.mod && <><b className="gcard-mod">{text.mod}</b>{' '}</>}<span className="gcard-pkg">{text.pkg}</span></span>}
      </span>
    </button>
  </article>;
});

type Row = { f: PreviewFile; order: number; text: CardText };

const LiveCard = memo(function LiveCard({ f, order, text, cards, onOpen }: {
  f: PreviewFile; order: number; text: CardText; cards: CardQueue; onOpen: (f: PreviewFile) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const key = cardKey(f);
  const queued = useSyncExternalStore(cards.subscribe, () => cards.get(key));
  const [broken, setBroken] = useState(false);
  const cachedCard = useMemo(() => (broken ? null : cachedView(f)), [broken, f]);
  const cached = !!cachedCard;
  const view = cachedCard ?? queued;
  const [near, setNear] = useState(false);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current!;
    const off = inView().add(el, on => { setShown(on); if (!on) cards.drop(key); else if (!cached) cards.want(key, f.path, order); });
    const offNear = nearView().add(el, setNear);
    return () => { off(); offNear(); cards.drop(key); };
  }, [key, order, cards, cached]);
  const open = useCallback(() => onOpen(f), [onOpen, f]);
  const lost = useCallback(() => (cached ? setBroken(true) : cards.lost(key, f.path, order)), [cached, cards, key, f, order]);
  const stale = view.status === 'done' && isStale(f, view.image);
  return <div ref={ref} className="gcard-slot" data-path={f.path}>
    <GalleryCard text={text} view={view} stale={stale} near={near} shown={shown} onOpen={open} onLost={lost} />
  </div>;
});

function sections(files: PreviewFile[]) {
  const head = commonHead(files);
  const major = majorityModule(files.map(f => f.module));
  const groups = groupsOf(byChanged(files).map(f => ({ f, pkg: packageOf(f, head) })));
  let order = 0;
  return groups.map(g => ({ name: g.name, rows: g.items.map(({ f, pkg }): Row => {
    const file = stemOf(f), mod = moduleOf(f.module);
    return { f, order: order++, text: { title: titleOf(file), file, names: previewNames(f.functions, file),
      mod: g.name == null ? moduleShown(mod, f.module, pkg, major) : '', pkg: g.name == null ? pkg : null } };
  }) }));
}

async function openFile(f: PreviewFile, { phrase, daemonText }: Messages) {
  if (f.path === activeKey(store.st)) { closeGallery(); return; }
  const r = await post('/viewer/open', { file: f.path }).then(r => r.json()).catch((e: Error) => ({ ok: false, message: phrase('open.failed', { why: e.message }) }));
  if (!r.ok) flash(daemonText(r.message) || phrase('open.cannot'));
}

export const GalleryGrid = memo(function GalleryGrid({ files, ready, cards, onOpen }: {
  files: PreviewFile[] | null; ready: boolean; cards: CardQueue; onOpen: (f: PreviewFile) => void;
}) {
  const { phrase } = useMessages();
  const groups = useMemo(() => (files ? sections(files) : null), [files]);
  return <div className="gallery-in">
    <div className="gallery-head">
      <h1 className="gallery-title">{phrase('gallery.title')}</h1>
      {files && <span className="gallery-n">{files.length}</span>}
      <span className="gallery-sort">{phrase('gallery.sort')}</span>
    </div>
    {!groups || (!ready && !groups.length) ? <p className="gallery-note">{phrase('quickopen.loading')}</p>
      : !groups.length ? <p className="gallery-note">{phrase('quickopen.none')}</p>
      : groups.map(g => <section key={g.name ?? ''} className="gallery-group">
          <h2 className="gallery-ghead">{g.name ?? phrase('gallery.other')}<span>{g.rows.length}</span></h2>
          <div className="gallery-grid">{g.rows.map(r => <LiveCard key={r.f.path} f={r.f} order={r.order} text={r.text} cards={cards} onOpen={onOpen} />)}</div>
        </section>)}
  </div>;
});

export function Gallery({ shown: on, state, draw, host }: { shown: boolean; state: ViewerState | null; draw: number; host?: HTMLElement }) {
  const messages = useMessages();
  const s = useLayer();
  const { element, place } = useHost(host);
  const scroll = useRef({ gallery: 0, board: 0, over: false });

  useLayoutEffect(() => {
    if (!state) return;
    const l = currentLayer();
    if (l.open && (state.screen === 'focus' || activeKey(state) !== l.openedOver)) closeGallery();
  }, [draw]);

  useLayoutEffect(() => {
    if (!element) return;
    const was = galleryShown();
    markShown(on);
    element.hidden = !on;
    if (on === was) return;
    const over = state?.screen === 'board' || state?.screen === 'vacant';
    if (on) {
      loadFiles();
      if (over) scroll.current.board = scrollY;
      scroll.current.over = over;
      const y = scroll.current.gallery;
      queueMicrotask(() => scrollTo(0, y));
    } else {
      scroll.current.gallery = scrollY;
      if (scroll.current.over && over && activeKey(state) === currentLayer().openedOver) { const y = scroll.current.board; queueMicrotask(() => scrollTo(0, y)); }
    }
  }, [on, element]);

  useLayoutEffect(() => { queue.pause(!on || !!s.sheet); }, [on, s.sheet]);
  useEffect(() => {
    if (s.sheet && (!on || (s.files && !s.files.some(f => f.path === s.sheet!.path)))) sheetClosed();
  }, [on, s.files, s.sheet]);

  const latest = useRef(messages);
  latest.current = messages;
  const onPeek = useCallback((f: PreviewFile) => openSheet(f.path), []);
  const peek = on && s.sheet ? s.files?.find(f => f.path === s.sheet!.path) ?? null : null;
  return place(<>
    <GalleryGrid files={s.files} ready={s.ready} cards={queue} onOpen={onPeek} />
    {peek && <SheetHost key={peek.path} f={peek} closing={s.sheet!.closing} onOpen={() => openFile(peek, latest.current)} />}
  </>, (ref, body) => <section id="galleryView" className="gallery" ref={ref}>{body}</section>);
}

function SheetHost({ f, closing, onOpen }: { f: PreviewFile; closing: boolean; onOpen(): void }) {
  const key = cardKey(f);
  const queued = useSyncExternalStore(queue.subscribe, () => queue.get(key));
  const cachedCard = useMemo(() => cachedView(f), [f]);
  const view = cachedCard ?? queued;
  useEffect(() => { if (!cachedCard) queue.urgent(key, f.path); }, [key]);
  const text = useMemo(() => ({ name: stemOf(f), pkg: packageOf(f, []), mod: moduleOf(f.module) }), [f]);
  return <GallerySheet file={f} text={text} view={view} closing={closing} onClose={closeSheet} onClosed={sheetClosed} onOpen={onOpen} />;
}

export function GalleryEntry({ on, count, host }: { on: boolean; count: number | null; host?: HTMLElement | null }) {
  const { phrase } = useMessages();
  const { element, place } = useHost(host);
  useLayoutEffect(() => {
    if (!element) return;
    element.classList.toggle('on', on);
    if (on) element.setAttribute('aria-current', 'page'); else element.removeAttribute('aria-current');
  }, [element, on]);
  useLayoutEffect(() => {
    if (!element) return;
    const click = () => { if (!on) openGallery(); };
    element.addEventListener('click', click);
    return () => element.removeEventListener('click', click);
  }, [element, on]);
  const body = <><AllIcon /><span className="rail-open-t">{phrase('rail.all')}</span>{count != null && <span className="rail-all-n">{count}</span>}</>;
  return place(body, (ref, children) => <button className={on ? 'rail-all on' : 'rail-all'} id="railAll" ref={ref} type="button">{children}</button>);
}
