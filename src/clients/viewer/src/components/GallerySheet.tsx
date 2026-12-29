import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { motionMs, motionToken, reduced } from '../runtime/motion';
import { useMessages } from '../messages';
import type { PreviewFile } from '../match';
import { stale, stemOf } from '../gallery/cards';
import { backLit, frames, leave, lit, plate, shot, shownAt, words, type Look, type Rect } from '../gallery/morph';
import type { CardImage, CardView } from '../gallery/queue';
import { Alert, FileName, GalleryImage, Names } from './GalleryParts';
import { useVeil } from './Veil';

export type SheetText = { title: string; file: string; names: string[]; pkg: string; mod: string };

const SCALE = 1.5, MIN_W = 420, EDGE = 16, STAGE_RATIO = 10 / 16, STAGE_INSET = 40, STAGE_MAX = .6, WIDE = 1.2, NAME_LINES = 3;

function sheetWidth(card: number) {
  const cap = Math.min(innerWidth - EDGE * 2, (innerHeight * STAGE_MAX + STAGE_INSET) / STAGE_RATIO);
  return Math.max(Math.min(MIN_W, cap), Math.min(cap, card * SCALE));
}

function shortLabel(name: string, stem: string) {
  const r = name.startsWith(stem) ? name.slice(stem.length) : name;
  return r.replace(/^Preview/, '').replace(/Preview$/, '').replace(/^_+|_+$/g, '');
}

function sheetSlots(view: CardView, f: Pick<PreviewFile, 'rel'>): Array<{ shot: CardImage; label: string }> {
  const stem = stemOf(f);
  return view.status === 'done' ? view.front.map(s => ({ shot: s.image, label: s.variant ?? shortLabel(s.name, stem) })) : [];
}

const Arrow = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const Close = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>;

const onScreen = (r: DOMRect) => r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && r.width > 0;
const rect = (el: Element): Rect => el.getBoundingClientRect();
const px = (v: string) => parseFloat(v) || 0;
type Pair = [Element, Look];

function item(layer: HTMLElement, at: Rect, kind: string) {
  const el = document.createElement('div');
  el.className = 'gsheet-fly-item';
  el.dataset.kind = kind;
  Object.assign(el.style, { left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px`, height: `${at.height}px` });
  layer.append(el);
  return el;
}

function flyShot(layer: HTMLElement, from: HTMLElement, dst: HTMLElement, back: boolean, edge: number, spill: number, hide: HTMLElement[], caps: Pair[]): Pair[] {
  const s = rect(from), d = rect(dst), box = item(layer, d, 'shot'), frame = document.createElement('div'), copy = dst.cloneNode(true) as HTMLElement;
  if (dst.closest('[data-stale]')) box.dataset.stale = '';
  frame.className = 'gsheet-fly-frame';
  copy.style.height = `${d.height}px`;
  frame.append(copy);
  box.append(frame);
  dst.style.visibility = 'hidden';
  hide.push(dst);
  const fs = getComputedStyle(from), ds = getComputedStyle(dst);
  const m = shot(s, d, { top: [px(fs.borderTopLeftRadius), px(ds.borderTopLeftRadius)], bottom: [px(fs.borderBottomLeftRadius), px(ds.borderBottomLeftRadius)] });
  const shade = m.shade(s.top + s.height >= edge - 1, spill);
  const out: Pair[] = [[box, p => ({ ...m.move(p), ...shade(p), ...(back ? { opacity: backLit(p) } : {}) })], [frame, m.frame]];
  const old = copy.querySelector('.gsheet-old');
  if (old) out.push([old, p => ({ opacity: lit(p) })]);
  const cap = dst.parentElement?.querySelector<HTMLElement>('.gsheet-cap');
  if (cap) {
    const c = rect(cap), tag = item(layer, c, 'cap');
    tag.append(cap.cloneNode(true));
    cap.style.visibility = 'hidden';
    hide.push(cap);
    caps.push([tag, m.under(c)]);
  }
  return out;
}

function flyText(layer: HTMLElement, from: HTMLElement, dst: HTMLElement, hide: HTMLElement[]): Pair {
  const s = rect(from), d = rect(dst), box = item(layer, d, 'text');
  box.append(dst.cloneNode(true));
  dst.style.visibility = 'hidden';
  hide.push(dst);
  const ratio = px(getComputedStyle(from).fontSize) / px(getComputedStyle(dst).fontSize);
  return [box, words(s, d, ratio, from.scrollWidth > from.clientWidth + 1).move];
}

function away(layer: HTMLElement, src: HTMLElement, to: { x: number; y: number }): Pair {
  const s = rect(src), box = item(layer, s, 'text');
  box.append(src.cloneNode(true));
  return [box, leave(s, to)];
}

function build(card: HTMLElement, sheet: HTMLElement, layer: HTMLElement, shadow: HTMLElement, hide: HTMLElement[]): Pair[] {
  const R = px(motionToken('--corner-large')), spill = px(motionToken('--space-12'));
  const cover = rect(card.querySelector('.gcard-cover')!), media = rect(sheet.querySelector('.gsheet-mediabg')!);
  const area = { left: sheet.offsetLeft, top: sheet.offsetTop, width: sheet.offsetWidth, height: sheet.offsetHeight };
  Object.assign(shadow.style, { left: `${area.left}px`, top: `${area.top}px`, width: `${area.width}px`, height: `${area.height}px` });
  const { box, shade } = plate(cover, area, media.height, R);
  const out: Pair[] = [[sheet, box], [shadow, shade]];
  const shots = [...sheet.querySelectorAll<HTMLElement>('.gsheet-shot')];
  const caps: Pair[] = [];
  const from = ['.gcard-ghost[data-g="l"]', '.gcard-ghost[data-g="r"]', '.gcard-shot'].map(q => card.querySelector<HTMLElement>(q));
  ([[from[0], shots[2]], [from[1], shots[1]], [from[2], shots[0]]] as const).forEach(([a, z], k) => {
    if (a && z) out.push(...flyShot(layer, a, z, k < 2, cover.top + cover.height, spill, hide, caps));
  });
  const file = card.querySelector<HTMLElement>('.gcard-file'), dfile = sheet.querySelector<HTMLElement>('.gsheet-file')!;
  const shift = file ? { x: rect(dfile).left - rect(file).left, y: rect(dfile).top - rect(file).top } : { x: 0, y: 0 };
  if (file) out.push(flyText(layer, file, dfile, hide));
  const n = card.querySelector<HTMLElement>('.gcard-n'), dn = sheet.querySelector<HTMLElement>('.gsheet-n');
  if (n && dn) out.push(flyText(layer, n, dn, hide));
  for (const [q, z] of [['.gcard-fns', '.gsheet-fns'], ['.gcard-loc', '.gsheet-loc'], ['.gcard-old', '']]) {
    const src = card.querySelector<HTMLElement>(q);
    if (!src) continue;
    const dst = z ? sheet.querySelector(z) : null, s = rect(src);
    out.push(away(layer, src, dst ? { x: rect(dst).left, y: rect(dst).top } : { x: s.left + shift.x, y: s.top + shift.y }));
  }
  const fail = card.querySelector<HTMLElement>('.gcard-fail');
  if (fail) {
    const r = rect(fail);
    out.push(away(layer, fail, { x: media.left + media.width / 2 - r.width / 2, y: media.top + media.height / 2 - r.height / 2 }));
  }
  for (const el of sheet.querySelectorAll('.gsheet-fns, .gsheet-loc, .gsheet-foot, .gsheet-x, .gsheet-failed')) out.push([el, p => ({ opacity: lit(p) })]);
  for (const el of sheet.querySelectorAll<HTMLElement>('.gsheet-cap')) if (!hide.includes(el)) out.push([el, p => ({ opacity: lit(p) })]);
  caps.forEach(([el]) => layer.append(el));
  return [...out, ...caps];
}

const fade: Look = p => ({ opacity: p });

function cycleFocus(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'Tab') return;
  const stops = [...e.currentTarget.querySelectorAll<HTMLElement>('button')];
  const at = stops.indexOf(document.activeElement as HTMLElement);
  const next = stops[(at + (e.shiftKey ? -1 : 1) + stops.length) % stops.length];
  if (!next) return;
  e.preventDefault();
  next.focus();
}

const cardOf = (path: string) => document.querySelector<HTMLElement>(`#galleryView .gcard-slot[data-path="${CSS.escape(path)}"] .gcard`);

function placeOf(path: string, el: HTMLElement): CSSProperties {
  const r = cardOf(path)?.getBoundingClientRect();
  const w = sheetWidth(r?.width ?? 0);
  const stage = `${Math.round(w * STAGE_RATIO - STAGE_INSET)}px`;
  el.style.width = `${w}px`;
  el.style.setProperty('--stage-h', stage);
  const h = el.offsetHeight;
  const cx = r ? r.left + r.width / 2 : innerWidth / 2, cy = r ? r.top + r.height / 2 : innerHeight / 2;
  return { width: w, left: Math.min(Math.max(EDGE, cx - w / 2), innerWidth - w - EDGE), top: Math.max(EDGE, Math.min(cy - h / 2, innerHeight - h - EDGE)),
    ['--stage-h' as string]: stage };
}

export function GallerySheet({ file, text, view, closing, byKey = false, onClose, onClosed, onOpen, onReopen }: {
  file: PreviewFile; text: SheetText; view: CardView; closing: boolean; byKey?: boolean; onClose(): void; onClosed(): void; onOpen(): void; onReopen(): void;
}) {
  const { phrase, serverText } = useMessages();
  const layer = useRef<HTMLDialogElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const shadow = useRef<HTMLSpanElement>(null);
  const fly = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties | null>(null);
  const slots = sheetSlots(view, file);
  const flow = slots.length && slots.every(s => s.shot.w > s.shot.h * WIDE) ? 'col' : 'row';
  const [drawn, setDrawn] = useState(view.status === 'done');
  const ready = view.status === 'error' || (view.status === 'done' && drawn);
  const count = view.status === 'done' ? view.sheets : 0;
  const [veil, settle, clearVeil] = useVeil(true, ready);
  const [pointer, setPointer] = useState(!byKey);
  const [active, setActive] = useState(false);
  const runs = useRef<Animation[]>([]);
  const span = useRef({ from: 0, to: 1 });
  const hidden = useRef<HTMLElement[]>([]);
  const started = useRef(false);
  const live = useRef(true);
  const settled = useRef(clearVeil);
  settled.current = clearVeil;

  const tidy = () => {
    fly.current?.replaceChildren();
    hidden.current.forEach(el => { el.style.visibility = ''; });
    hidden.current = [];
  };
  const shown = () => {
    const timing = runs.current[0]?.effect?.getComputedTiming();
    return timing ? shownAt(span.current.from, span.current.to, timing.progress) : span.current.to;
  };
  const finish = () => {
    if (!live.current) return;
    const c = cardOf(file.path);
    layer.current!.style.visibility = 'hidden';
    if (layer.current!.open) layer.current!.close();
    if (c) { c.style.visibility = ''; c.querySelector<HTMLElement>('.gcard-hit')?.focus({ preventScroll: true }); }
    onClosed();
  };
  const run = (to: number) => {
    const el = sheet.current!, c = cardOf(file.path);
    const from = runs.current.length ? shown() : 1 - to;
    runs.current.forEach(a => a.cancel());
    runs.current = [];
    tidy();
    span.current = { from, to };
    setActive(false);
    const morph = !!c && !reduced.matches && onScreen(c.getBoundingClientRect());
    if (morph) c.style.visibility = 'hidden';
    el.dataset.morph = '';
    const pairs: Pair[] = morph ? build(c, el, fly.current!, shadow.current!, hidden.current) : [[el, fade]];
    pairs.push([scrim.current!, fade]);
    const opts: KeyframeAnimationOptions = { duration: motionMs('--duration-long3'), easing: motionToken('--easing-spring'), fill: 'both' };
    const mine = runs.current = pairs.map(([e, look]) => e.animate(frames(from, to, look), opts));
    mine[0].finished.then(() => {
      if (runs.current !== mine) return;
      if (!to) { finish(); return; }
      mine.forEach(a => a.cancel());
      runs.current = [];
      tidy();
      delete el.dataset.morph;
      settled.current();
      setActive(true);
    }, () => undefined);
  };

  useLayoutEffect(() => {
    const root = document.documentElement, body = document.body;
    const keep = [root.style.overflow, body.style.overflow, root.style.scrollbarGutter];
    root.style.scrollbarGutter = 'stable';
    root.style.overflow = body.style.overflow = 'hidden';
    if (!layer.current!.open) layer.current!.showModal();
    setPlace(placeOf(file.path, sheet.current!));
    let frame = 0;
    const resize = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => { if (sheet.current) setPlace(placeOf(file.path, sheet.current)); }); };
    addEventListener('resize', resize);
    return () => {
      live.current = false;
      removeEventListener('resize', resize);
      cancelAnimationFrame(frame);
      root.style.overflow = keep[0]; body.style.overflow = keep[1]; root.style.scrollbarGutter = keep[2];
      const card = cardOf(file.path);
      if (card) card.style.visibility = '';
      tidy();
    };
  }, []);

  useLayoutEffect(() => {
    if (!place) return;
    if (started.current) { if (runs.current.length) run(span.current.to); return; }
    started.current = true;
    run(1);
  }, [place]);

  useLayoutEffect(() => { if (active) sheet.current?.querySelector<HTMLElement>('.gsheet-go')?.focus({ preventScroll: true }); }, [active]);

  useLayoutEffect(() => { if (runs.current.length) run(span.current.to); }, [ready, slots.length]);

  useLayoutEffect(() => {
    if (!started.current) return;
    if (closing && sheet.current!.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    run(closing ? 0 : 1);
  }, [closing]);

  const why = view.status === 'error' ? serverText(view.failure) : '';
  return createPortal(<dialog ref={layer} className="gsheet-layer" aria-label={text.file} onCancel={e => { e.preventDefault(); onClose(); }}>
    <div ref={scrim} className="gsheet-scrim" onClick={onClose} />
    <span ref={shadow} className="gsheet-shade" />
    <section ref={sheet} className={closing ? 'gsheet closing' : 'gsheet'} onPointerDown={closing ? e => { e.preventDefault(); onReopen(); } : undefined} data-cap={slots.some(s => s.label) || undefined} data-ready={active || undefined} data-veil={veil} data-pointer={pointer || undefined} onAnimationEnd={settle}
      style={place ?? { visibility: 'hidden' }} onKeyDown={e => { setPointer(false); cycleFocus(e); }}>
      <span className="gsheet-shell" />
      <span className="gsheet-mediabg" />
      {view.status === 'error' && <span className="gsheet-failed"><Alert /><span className="gsheet-failed-t">{phrase('gallery.failed')}</span>
        {why && <span className="gsheet-failed-why">{why}</span>}</span>}
      <div className="gsheet-stage" data-flow={flow} style={{ ['--k' as string]: slots.length }}>
        {slots.map((s, i) => { const old = stale(file, s.shot); return <span key={i} className="gsheet-fig" data-stale={old || undefined} style={{ zIndex: slots.length - i }}>
          <span className="gsheet-shot">
            {old && <span className="gsheet-old" data-tip={phrase('gallery.stale.why')}>{phrase('gallery.stale')}</span>}
            <GalleryImage src={s.shot.url} width={s.shot.w} height={s.shot.h} alt="" onLoad={i ? undefined : () => setDrawn(true)} onError={i ? undefined : () => setDrawn(true)} /></span>
          {s.label && <span className="gsheet-cap">{s.label}</span>}</span>; })}
      </div>
      <div className="gsheet-body" inert={!active}>
        <span className="gsheet-head">
          <FileName className="gsheet-file" title={text.title} file={text.file} />
          {count > 1 && <span className="gsheet-n">{phrase('board.count', { n: count })}</span>}
        </span>
        {text.names.length > 0 && <Names className="gsheet-fns" names={text.names} lines={NAME_LINES} />}
        {text.pkg && <span className="gsheet-loc">{text.mod && <><b className="gsheet-mod">{text.mod}</b>{' '}</>}{text.pkg}</span>}
        <span className="gsheet-foot"><button className="gsheet-go" type="button" onClick={onOpen}><span>{phrase('gallery.sheet.open')}</span><Arrow /></button></span>
      </div>
      <button className="icon-btn gsheet-x" type="button" inert={!active} onClick={onClose} aria-label={phrase('gallery.sheet.close')} data-tip={phrase('gallery.sheet.close')}><Close /></button>
    </section>
    <div ref={fly} className="gsheet-fly" aria-hidden="true" />
  </dialog>, document.body);
}
