export type Box = { left: number; top: number; width: number; height: number };
export type Curve = readonly [number, number, number, number];

export function parseCurve(value: string): Curve | null {
  const m = /^cubic-bezier\(([^)]+)\)$/.exec(value.trim());
  const n = m?.[1].split(',').map(Number);
  return n?.length === 4 && n.every(Number.isFinite) ? [n[0], n[1], n[2], n[3]] : null;
}

export function ease([x1, y1, x2, y2]: Curve, x: number) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t ** 2 * (1 - t) + t ** 3;
  let lo = 0, hi = 1, t = x;
  for (let i = 0; i < 24; i++) {
    t = (lo + hi) / 2;
    if (at(x1, x2, t) < x) lo = t; else hi = t;
  }
  return at(y1, y2, t);
}

export type Flight = { from: Box; to: Box; visible: number; radius: [number, number]; spread: number };

export function flightFrames({ from, to, visible, radius: [r0, r1], spread }: Flight, curve: Curve, steps = 16): Keyframe[] {
  const scale = to.width / from.width;
  const dx = to.left - from.left, dy = to.top - from.top;
  const cut = Math.max(0, to.height - visible) / scale;
  const px = (value: number) => `${Math.round(value * 1000) / 1000 || 0}px`;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const p = ease(curve, i / steps), k = 1 + (scale - 1) * p;
    const r = (r0 + (r1 - r0) * p) / k;
    const out = -spread * Math.max(0, 1 - p * 2.5) / k;
    return {
      offset: i / steps,
      transform: `translate(${px(dx * p)}, ${px(dy * p)}) scale(${Math.round(k * 1e4) / 1e4})`,
      borderRadius: px(r),
      clipPath: `inset(${px(out)} ${px(out)} ${px(out + cut * p)} ${px(out)} round ${px(r)})`,
    };
  });
}

export function rippleSteps(distance: number, fast: boolean) {
  return Math.min(fast ? 8 : 15, Math.sqrt(distance) * (fast ? .3 : .55));
}
