export type TipBox = { left: number; right: number; top: number; bottom: number; width: number; height: number };
export type TipSize = { w: number; h: number };
export type TipPlacement = { left: number; top: number; origin: string };

export function placeTooltip(
  target: TipBox,
  tip: TipSize,
  view: TipSize,
  gap: number,
  edge: number,
  sideBox?: TipBox | null,
): TipPlacement {
  if (sideBox) {
    const right = sideBox.right + gap;
    const leftSide = sideBox.left - gap - tip.w;
    const fitsRight = right + tip.w <= view.w - edge;
    const fitsLeft = leftSide >= edge;
    if (fitsRight || fitsLeft) {
      const x = fitsRight ? right : leftSide;
      const top = Math.max(edge, Math.min(target.top + target.height / 2 - tip.h / 2, view.h - edge - tip.h));
      const yOrigin = Math.round(target.top + target.height / 2 - top);
      return { left: Math.round(x), top: Math.round(top), origin: `${fitsRight ? 0 : '100%'} ${yOrigin}px` };
    }
  }
  const below = target.bottom + gap + tip.h <= view.h - edge || target.top - gap - tip.h < edge;
  const top = below ? target.bottom + gap : target.top - gap - tip.h;
  const left = Math.max(edge, Math.min(target.left + target.width / 2 - tip.w / 2, view.w - edge - tip.w));
  return {
    left: Math.round(left),
    top: Math.round(top),
    origin: `${Math.round(target.left + target.width / 2 - left)}px ${below ? 0 : '100%'}`,
  };
}
