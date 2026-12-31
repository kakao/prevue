import { motionToken } from '../../../shared/ui/motion-token';
import { backLit, leave, lit, plate, shot, words, type Look, type Rect } from '../model/morph';
import styles from './GallerySheet.module.css';

export type Moving = [Element, Look];
type Stage = { card: HTMLElement; panel: HTMLElement; layer: HTMLElement; shade: HTMLElement; hide(el: HTMLElement): void; pendingShots: MutationObserver[] };

export const cardPart = (card: Element, name: string) => card.querySelector<HTMLElement>(`[data-gallery=${name}]`);
export const sheetPart = (root: Element, name: string) => root.querySelector<HTMLElement>(`[data-sheet=${name}]`);
const sheetParts = (root: Element, ...names: string[]) => [...root.querySelectorAll<HTMLElement>(names.map(n => `[data-sheet=${n}]`).join())];
const rect = (el: Element): Rect => el.getBoundingClientRect();
const px = (v: string) => parseFloat(v) || 0;

function flyer(layer: HTMLElement, at: Rect, kind: string) {
  const el = document.createElement('div');
  el.className = styles.flyer;
  el.dataset.sheet = 'flyer';
  el.dataset.kind = kind;
  Object.assign(el.style, { left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px`, height: `${at.height}px` });
  layer.append(el);
  return el;
}

function flyShot({ layer, hide, pendingShots }: Stage, from: HTMLElement, dst: HTMLElement, back: boolean, edge: number, spill: number): { moving: Moving[]; cap?: Moving } {
  const s = rect(from), d = rect(dst);
  if (!s.width || !d.width || !d.height) return { moving: [] };
  const box = flyer(layer, d, 'shot'), frame = document.createElement('div'), copy = dst.cloneNode(true) as HTMLElement;
  const image = dst.querySelector('img')!, movingImage = copy.querySelector('img')!;
  if (!image.hasAttribute('src')) {
    const observer = new MutationObserver(() => { movingImage.src = image.src; });
    observer.observe(image, { attributeFilter: ['src'] });
    pendingShots.push(observer);
  }
  if (dst.closest('[data-stale]')) box.dataset.stale = '';
  frame.className = styles.flyerFrame;
  frame.dataset.sheet = 'frame';
  copy.style.height = `${d.height}px`;
  frame.append(copy);
  box.append(frame);
  hide(dst);
  const fs = getComputedStyle(from), ds = getComputedStyle(dst);
  const m = shot(s, d, { top: [px(fs.borderTopLeftRadius), px(ds.borderTopLeftRadius)], bottom: [px(fs.borderBottomLeftRadius), px(ds.borderBottomLeftRadius)] });
  const shade = m.shade(s.top + s.height >= edge - 1, spill);
  const moving: Moving[] = [[box, p => ({ ...m.move(p), ...shade(p), ...(back ? { opacity: backLit(p) } : {}) })], [frame, m.frame]];
  const old = sheetPart(copy, 'old');
  if (old) moving.push([old, p => ({ opacity: lit(p) })]);
  const cap = dst.parentElement && sheetPart(dst.parentElement, 'cap');
  if (!cap) return { moving };
  const c = rect(cap), tag = flyer(layer, c, 'cap');
  tag.append(cap.cloneNode(true));
  hide(cap);
  return { moving, cap: [tag, m.under(c)] };
}

function flyText({ layer, hide }: Stage, from: HTMLElement, dst: HTMLElement): Moving {
  const s = rect(from), d = rect(dst), box = flyer(layer, d, 'text');
  box.append(dst.cloneNode(true));
  hide(dst);
  const ratio = px(getComputedStyle(from).fontSize) / px(getComputedStyle(dst).fontSize);
  return [box, words(s, d, ratio, from.scrollWidth > from.clientWidth + 1).move];
}

function away({ layer }: Stage, src: HTMLElement, to: { x: number; y: number }): Moving {
  const s = rect(src), box = flyer(layer, s, 'text');
  box.append(src.cloneNode(true));
  return [box, leave(s, to)];
}

export function flight(stage: Stage): Moving[] {
  const { card, panel, layer, shade } = stage;
  const radius = px(motionToken('--corner-large')), spill = px(motionToken('--space-12'));
  const cover = rect(cardPart(card, 'cover')!), media = rect(sheetPart(panel, 'media')!);
  const area = { left: panel.offsetLeft, top: panel.offsetTop, width: panel.offsetWidth, height: panel.offsetHeight };
  Object.assign(shade.style, { left: `${area.left}px`, top: `${area.top}px`, width: `${area.width}px`, height: `${area.height}px` });
  const body = plate(cover, area, media.height, radius);
  const out: Moving[] = [[panel, body.box], [shade, body.shade]], caps: Moving[] = [];
  const shots = sheetParts(panel, 'shot');
  const from = [card.querySelector<HTMLElement>('[data-g=l]'), card.querySelector<HTMLElement>('[data-g=r]'), cardPart(card, 'shot')];
  ([[from[0], shots[2]], [from[1], shots[1]], [from[2], shots[0]]] as const).forEach(([a, z], k) => {
    if (!a || !z) return;
    const { moving, cap } = flyShot(stage, a, z, k < 2, cover.top + cover.height, spill);
    out.push(...moving);
    if (cap) caps.push(cap);
  });
  const file = cardPart(card, 'file'), sheetFile = sheetPart(panel, 'file')!;
  const shift = file ? { x: rect(sheetFile).left - rect(file).left, y: rect(sheetFile).top - rect(file).top } : { x: 0, y: 0 };
  if (file) out.push(flyText(stage, file, sheetFile));
  const count = cardPart(card, 'count'), sheetCount = sheetPart(panel, 'count');
  if (count && sheetCount) out.push(flyText(stage, count, sheetCount));
  for (const name of ['names', 'place', 'stale']) {
    const src = cardPart(card, name);
    if (!src) continue;
    const dst = sheetPart(panel, name), s = rect(src);
    out.push(away(stage, src, dst ? { x: rect(dst).left, y: rect(dst).top } : { x: s.left + shift.x, y: s.top + shift.y }));
  }
  const fail = cardPart(card, 'fail');
  if (fail) {
    const r = rect(fail);
    out.push(away(stage, fail, { x: media.left + media.width / 2 - r.width / 2, y: media.top + media.height / 2 - r.height / 2 }));
  }
  const fresh = [...sheetParts(panel, 'names', 'place', 'foot', 'close', 'failed'), ...sheetParts(panel, 'cap').filter(el => el.style.visibility !== 'hidden')];
  for (const el of fresh) out.push([el, p => ({ opacity: lit(p) })]);
  for (const [el] of caps) layer.append(el);
  return [...out, ...caps];
}
