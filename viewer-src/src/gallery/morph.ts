export type Rect = { left: number; top: number; width: number; height: number };
export type Look = (p: number) => Keyframe;

const SAMPLES = 12;
const SWAP = { out: .5, inFrom: .4, inTo: .9, backFrom: .15, backTo: .5 };

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const mix = (a: number, z: number, p: number) => a + (z - a) * p;

export const frames = (from: number, to: number, look: Look, samples = SAMPLES): Keyframe[] =>
  Array.from({ length: samples + 1 }, (_, k) => ({ ...look(mix(from, to, k / samples)), offset: k / samples }));

export const shownAt = (from: number, to: number, eased: number | null | undefined) => clamp(mix(from, to, eased ?? 1));

export const lit = (p: number) => clamp((p - SWAP.inFrom) / (SWAP.inTo - SWAP.inFrom));
export const gone = (p: number) => 1 - clamp(p / SWAP.out);
export const backLit = (p: number) => clamp((p - SWAP.backFrom) / (SWAP.backTo - SWAP.backFrom));

export function plate(cover: Rect, sheet: Rect, media: number, radius: number) {
  const sx = cover.width / sheet.width, sy = cover.height / media;
  const scale = (p: number) => [mix(sx, 1, p), mix(sy, 1, p)] as const;
  const shown = (p: number) => sheet.height - (sheet.height - media) * (1 - p);
  const move = (p: number) => `translate(${(cover.left - sheet.left) * (1 - p)}px, ${(cover.top - sheet.top) * (1 - p)}px)`;
  const box: Look = p => {
    const [x, y] = scale(p);
    return { transform: `${move(p)} scale(${x}, ${y})`, clipPath: `inset(0 0 ${sheet.height - shown(p)}px 0 round ${radius / x}px / ${radius / y}px)` };
  };
  const shade: Look = p => {
    const [x, y] = scale(p), h = y * shown(p) / sheet.height;
    return { transform: `${move(p)} scale(${x}, ${h})`, borderRadius: `${radius / x}px / ${radius / h}px`, opacity: p };
  };
  return { box, shade };
}

export function shot(src: Rect, dst: Rect, radii: { top: [number, number]; bottom: [number, number] }) {
  const s = src.width / dst.width, at = (p: number) => mix(s, 1, p);
  const cut = dst.height - src.height / s;
  const height = (p: number) => dst.height - cut * (1 - p);
  const move: Look = p => ({ transform: `translate(${(src.left - dst.left) * (1 - p)}px, ${(src.top - dst.top) * (1 - p)}px) scale(${at(p)})` });
  const frame: Look = p => {
    const t = mix(...radii.top, p) / at(p), b = mix(...radii.bottom, p) / at(p);
    return { height: `${height(p)}px`, borderRadius: `${t}px ${t}px ${b}px ${b}px` };
  };
  const shade = (flush: boolean, spill: number): Look => p =>
    ({ clipPath: `inset(${-spill}px ${-spill}px ${flush ? dst.height - height(p) - spill * p : -spill}px ${-spill}px)` });
  const under = (el: Rect): Look => p => {
    const k = at(p), x = (src.left - dst.left) * (1 - p) + (el.left - dst.left) * (k - 1);
    const y = (src.top - dst.top) * (1 - p) + (height(p) - dst.height) * k + (el.top - dst.top) * (k - 1);
    return { transform: `translate(${x}px, ${y}px) scale(${k})`, opacity: lit(p) };
  };
  return { move, frame, shade, under, height, scale: s };
}

export function words(src: Rect, dst: Rect, fontRatio: number, clipped: boolean) {
  const s = fontRatio, at = (p: number) => mix(s, 1, p);
  const dy = src.top + src.height / 2 - dst.height * s / 2 - dst.top;
  const width = clipped ? (p: number) => mix(src.width / s, dst.width, p) : null;
  const move: Look = p => ({ transform: `translate(${(src.left - dst.left) * (1 - p)}px, ${dy * (1 - p)}px) scale(${at(p)})`,
    ...(width ? { width: `${width(p)}px` } : {}) });
  return { move };
}

export function leave(src: Rect, to: { x: number; y: number }): Look {
  return p => ({ transform: `translate(${(to.x - src.left) * p}px, ${(to.y - src.top) * p}px)`, opacity: gone(p) });
}
