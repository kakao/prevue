export type Sample = { t: number; w: number; h: number };
export type Reach = { w: [number, number]; h: [number, number] };

export const AHEAD_MS = 45;
export const WINDOW_MS = 80;
export const STILL_MS = 40;
export const MIN_SPAN_MS = 12;
export const MIN_SPEED = 0.05;

export function track(trail: Sample[], sample: Sample): Sample[] {
  const kept = trail.filter(s => sample.t - s.t <= WINDOW_MS && s.t <= sample.t);
  kept.push(sample);
  return kept;
}

function axisAhead(from: number, to: number, span: number, [lo, hi]: [number, number]) {
  const speed = (to - from) / span;
  if (Math.abs(speed) < MIN_SPEED) return to;
  return Math.min(hi, Math.max(lo, Math.round(to + speed * AHEAD_MS)));
}

export function ahead(trail: Sample[], now: number, reach: Reach): { w: number; h: number } | null {
  const last = trail[trail.length - 1];
  if (!last) return null;
  const first = trail[0], span = last.t - first.t;
  if (now - last.t > STILL_MS || span < MIN_SPAN_MS) return { w: last.w, h: last.h };
  return { w: axisAhead(first.w, last.w, span, reach.w), h: axisAhead(first.h, last.h, span, reach.h) };
}
