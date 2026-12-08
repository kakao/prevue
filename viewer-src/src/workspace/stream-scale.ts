const FULL_RATIO = 0.95;

export function streamRatio(sentWidth: number, fullWidth: number): number {
  const ratio = sentWidth / fullWidth;
  return ratio >= FULL_RATIO ? 1 : ratio;
}

export function shotScale(cssPerDp: number, pxPerDp: number, ratio: number): number {
  return cssPerDp / (pxPerDp * ratio);
}

export function fullStill(natural: { w: number; h: number }, full: { w: number; h: number }, ratio: number): boolean {
  return ratio < 1 && natural.w === full.w && natural.h === full.h;
}
