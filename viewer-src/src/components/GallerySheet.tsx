import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { motionMs, motionToken, reduced } from '../runtime/motion';
import { useMessages } from '../messages';
import type { PreviewFile } from '../match';
import { stale, stemOf } from '../gallery/cards';
import type { CardImage, CardView } from '../gallery/queue';
import { Alert, FileName, Names } from './GalleryParts';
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
const box = (el: Element | null) => el?.getBoundingClientRect() ?? null;

const morph = (from: DOMRect, to: DOMRect): Keyframe[] => [
  { transformOrigin: 'top left', transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})` },
  { transformOrigin: 'top left', transform: 'none' }];
const shift = (dx: number, dy: number): Keyframe[] => [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }];

function reveal(from: DOMRect, to: DOMRect): Keyframe[] {
  const sx = from.width / to.width, steps = 16;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps, sc = sx + (1 - sx) * t;
    const shown = from.height + (to.height - from.height) * t;
    const cut = Math.max(0, Math.min(100, (1 - shown / (to.height * sc)) * 100));
    return { offset: t, transformOrigin: 'top left', clipPath: `inset(0 0 ${cut}% 0)`,
      transform: `translate(${(from.left - to.left) * (1 - t)}px, ${(from.top - to.top) * (1 - t)}px) scale(${sc})` };
  });
}

type Step = { el: Element; kf: Keyframe[]; fade?: boolean; op?: [number, number, number, number] };

function plan(card: HTMLElement, sheet: HTMLElement): Step[] {
  const q = (sel: string) => sheet.querySelector(sel)!;
  const hit = box(card.querySelector('.gcard-hit'))!, cover = box(card.querySelector('.gcard-cover'))!;
  const shell = box(q('.gsheet-shell'))!, media = box(q('.gsheet-mediabg'))!;
  const steps: Step[] = [{ el: q('.gsheet-shell'), kf: morph(hit, shell) }, { el: q('.gsheet-mediabg'), kf: morph(cover, media) }];
  sheet.querySelectorAll('.gsheet-failed').forEach(t => steps.push({ el: t, kf: morph(cover, box(t)!) }));
  const inside = (t: Element): Step => {
    const tr = box(t)!, cutR = Math.max(0, tr.width - hit.width), cutB = Math.max(0, tr.height - hit.height);
    return { el: t, kf: [{ transform: `translate(${hit.left - tr.left}px, ${hit.top - tr.top}px)`, clipPath: `inset(0 ${cutR}px ${cutB}px 0)` },
      { transform: 'none', clipPath: 'inset(0 0 0 0)' }], fade: true };
  };
  const from = (t: Element | null, f: Element | null, move: (t: Element, f: Element) => void) => { if (t) (f ? move(t, f) : steps.push(inside(t))); };
  const cross = (t: Element, f: Element) => {
    const fr = box(f)!, tr = box(t)!;
    const ghost = f.cloneNode(true) as HTMLElement;
    ghost.classList.add('gsheet-ghost');
    Object.assign(ghost.style, { position: 'fixed', left: `${fr.left}px`, top: `${fr.top}px`, width: `${fr.width}px`, height: `${fr.height}px`, margin: '0', pointerEvents: 'none' });
    sheet.parentElement!.appendChild(ghost);
    const cutR = Math.max(0, tr.width - fr.width), cutB = Math.max(0, tr.height - fr.height);
    steps.push({ el: t, kf: [{ transform: `translate(${fr.left - tr.left}px, ${fr.top - tr.top}px)`, clipPath: `inset(0 ${cutR}px ${cutB}px 0)` },
      { transform: 'none', clipPath: 'inset(0 0 0 0)' }], op: [0, 1, .3, .8] });
    steps.push({ el: ghost, kf: [{ transform: 'none' }, { transform: `translate(${tr.left - fr.left}px, ${tr.top - fr.top}px)` }], op: [1, 0, 0, .5] });
  };
  const slide = (t: Element, f: Element) => { const fr = box(f)!, tr = box(t)!; steps.push({ el: t, kf: shift(fr.left - tr.left, fr.top - tr.top) }); };
  dropGhosts(sheet);
  const shot = card.querySelector('.gcard-shot');
  sheet.querySelectorAll('.gsheet-shot').forEach(t => from(t, shot, (t, f) => steps.push({ el: t, kf: reveal(box(f)!, box(t)!) })));
  from(q('.gsheet-file'), card.querySelector('.gcard-file'), cross);
  from(sheet.querySelector('.gsheet-n'), card.querySelector('.gcard-n'), slide);
  sheet.querySelectorAll('.gsheet-cap, .gsheet-fns, .gsheet-loc, .gsheet-x').forEach(t => steps.push(inside(t)));
  steps.push({ el: q('.gsheet-go'), kf: shift(hit.right - shell.right, hit.bottom - shell.bottom), fade: true });
  return steps;
}

const scripted = (el: Element) => el.getAnimations({ subtree: true }).filter(a => !(a instanceof CSSAnimation || a instanceof CSSTransition));
const dropGhosts = (sheet: HTMLElement) => sheet.parentElement?.querySelectorAll('.gsheet-ghost').forEach(g => g.remove());
const backwards = (kf: Keyframe[]) => kf.slice().reverse().map((k, i, all) => ({ ...k, offset: k.offset == null ? (all.length === 1 ? 1 : i / (all.length - 1)) : 1 - (k.offset as number) }));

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

export function GallerySheet({ file, text, view, closing, byKey = false, onClose, onClosed, onOpen }: {
  file: PreviewFile; text: SheetText; view: CardView; closing: boolean; byKey?: boolean; onClose(): void; onClosed(): void; onOpen(): void;
}) {
  const { phrase, daemonText } = useMessages();
  const layer = useRef<HTMLDialogElement>(null);
  const sheet = useRef<HTMLElement>(null);
  const [place, setPlace] = useState<CSSProperties | null>(null);
  const slots = sheetSlots(view, file);
  const flow = slots.length && slots.every(s => s.shot.w > s.shot.h * WIDE) ? 'col' : 'row';
  const [drawn, setDrawn] = useState(view.status === 'done');
  const ready = view.status === 'error' || (view.status === 'done' && drawn);
  const count = view.status === 'done' ? view.sheets : 0;
  const [veil, settle] = useVeil(true, ready);
  const [pointer, setPointer] = useState(!byKey);

  useLayoutEffect(() => {
    const root = document.documentElement, body = document.body;
    const keep = [root.style.overflow, body.style.overflow, root.style.scrollbarGutter];
    root.style.scrollbarGutter = 'stable';
    root.style.overflow = body.style.overflow = 'hidden';
    if (!layer.current!.open) layer.current!.showModal();
    const c = cardOf(file.path), r = c?.getBoundingClientRect(), el = sheet.current!;
    const w = sheetWidth(r?.width ?? 0);
    const stage = `${Math.round(w * STAGE_RATIO - STAGE_INSET)}px`;
    el.style.width = `${w}px`;
    el.style.setProperty('--stage-h', stage);
    const h = el.offsetHeight;
    const cx = r ? r.left + r.width / 2 : innerWidth / 2, cy = r ? r.top + r.height / 2 : innerHeight / 2;
    setPlace({ width: w, left: Math.min(Math.max(EDGE, cx - w / 2), innerWidth - w - EDGE), top: Math.max(EDGE, Math.min(cy - h / 2, innerHeight - h - EDGE)),
      ['--stage-h' as string]: stage });
    return () => {
      root.style.overflow = keep[0]; body.style.overflow = keep[1]; root.style.scrollbarGutter = keep[2];
      const card = cardOf(file.path);
      if (card) card.style.visibility = '';
      if (sheet.current) dropGhosts(sheet.current);
    };
  }, []);

  useLayoutEffect(() => {
    if (!place) return;
    const c = cardOf(file.path), el = sheet.current!;
    const dur = motionMs('--duration-long3'), ease = motionToken('--easing-spring'), fade = motionMs('--duration-medium2');
    el.parentElement!.querySelector('.gsheet-scrim')!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: fade });
    el.querySelector<HTMLElement>('.gsheet-go')?.focus({ preventScroll: true });
    if (!c || reduced.matches || !onScreen(c.getBoundingClientRect())) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: fade }); return; }
    const runs: Animation[] = [];
    for (const s of plan(c, el)) {
      runs.push(s.el.animate(s.kf, { duration: dur, easing: ease }));
      if (s.fade) s.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: fade, delay: dur * .35, fill: 'backwards' });
      if (s.op) runs.push(s.el.animate([{ opacity: s.op[0] }, { opacity: s.op[1] }], { delay: dur * s.op[2], duration: dur * (s.op[3] - s.op[2]), fill: 'both' }));
    }
    c.style.visibility = 'hidden';
    Promise.all(runs.map(a => a.finished)).then(() => {
      dropGhosts(el);
      scripted(el).forEach(a => { if ((a.effect as KeyframeEffect | null)?.getKeyframes().some(k => 'opacity' in k)) a.cancel(); });
    }).catch(() => undefined);
  }, [place]);

  useLayoutEffect(() => {
    if (!closing) return;
    const c = cardOf(file.path), el = sheet.current!;
    let live = true;
    const finish = () => {
      if (!live) return;
      el.parentElement!.style.visibility = 'hidden';
      if (layer.current?.open) layer.current.close();
      if (c) { c.style.visibility = ''; c.querySelector<HTMLElement>('.gcard-hit')?.focus({ preventScroll: true }); }
      onClosed();
    };
    const dur = motionMs('--duration-long1'), ease = motionToken('--easing-standard'), quick = motionMs('--duration-short2');
    scripted(el.parentElement!).forEach(a => a.cancel());
    if (el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    dropGhosts(el);
    el.classList.add('closing');
    const runs: Animation[] = [el.parentElement!.querySelector('.gsheet-scrim')!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur, easing: ease, fill: 'forwards' })];
    if (c && !reduced.matches && onScreen(c.getBoundingClientRect())) {
      for (const s of plan(c, el)) {
        runs.push(s.el.animate(backwards(s.kf), { duration: dur, easing: ease, fill: 'forwards' }));
        if (s.fade) runs.push(s.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: quick, fill: 'forwards' }));
        if (s.op) runs.push(s.el.animate([{ opacity: s.op[1] }, { opacity: s.op[0] }], { delay: dur * (1 - s.op[3]), duration: dur * (s.op[3] - s.op[2]), fill: 'both' }));
      }
    } else {
      runs.push(el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: motionMs('--duration-short4'), easing: ease, fill: 'forwards' }));
    }
    Promise.all(runs.map(a => a.finished)).then(finish).catch(() => undefined);
    return () => { live = false; };
  }, [closing]);

  const why = view.status === 'error' ? daemonText(view.failure) : '';
  return createPortal(<dialog ref={layer} className="gsheet-layer" aria-label={text.file} onCancel={e => { e.preventDefault(); onClose(); }}>
    <div className="gsheet-scrim" onClick={onClose} />
    <section ref={sheet} className="gsheet" data-cap={slots.some(s => s.label) || undefined} data-veil={veil} data-pointer={pointer || undefined} onAnimationEnd={settle}
      style={place ?? { visibility: 'hidden' }} onKeyDown={e => { setPointer(false); cycleFocus(e); }}>
      <span className="gsheet-shell" />
      <span className="gsheet-mediabg" />
      {view.status === 'error' && <span className="gsheet-failed"><Alert /><span className="gsheet-failed-t">{phrase('gallery.failed')}</span>
        {why && <span className="gsheet-failed-why">{why}</span>}</span>}
      <div className="gsheet-stage" data-flow={flow} style={{ ['--k' as string]: slots.length }}>
        {slots.map((s, i) => { const old = stale(file, s.shot); return <span key={i} className="gsheet-fig" data-stale={old || undefined} style={{ zIndex: slots.length - i }}>
          <span className="gsheet-shot">
            {old && <span className="gsheet-old" data-tip={phrase('gallery.stale.why')}>{phrase('gallery.stale')}</span>}
            <img src={s.shot.url} width={s.shot.w} height={s.shot.h} alt="" onLoad={i ? undefined : () => setDrawn(true)} onError={i ? undefined : () => setDrawn(true)} /></span>
          {s.label && <span className="gsheet-cap">{s.label}</span>}</span>; })}
      </div>
      <div className="gsheet-body">
        <span className="gsheet-head">
          <FileName className="gsheet-file" title={text.title} file={text.file} />
          {count > 1 && <span className="gsheet-n">{phrase('board.count', { n: count })}</span>}
        </span>
        {text.names.length > 0 && <Names className="gsheet-fns" names={text.names} lines={NAME_LINES} />}
        {text.pkg && <span className="gsheet-loc">{text.mod && <><b className="gsheet-mod">{text.mod}</b>{' '}</>}{text.pkg}</span>}
        <span className="gsheet-foot"><button className="gsheet-go" type="button" onClick={onOpen}><span>{phrase('gallery.sheet.open')}</span><Arrow /></button></span>
      </div>
      <button className="icon-btn gsheet-x" type="button" onClick={onClose} aria-label={phrase('gallery.sheet.close')} data-tip={phrase('gallery.sheet.close')}><Close /></button>
    </section>
  </dialog>, document.body);
}
