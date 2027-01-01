import { mark, stepCursor } from './board-state';

export const cardElement = (index: number | null) => document.querySelector<HTMLElement>(`#cards [data-part=card][data-i="${index}"]`);

export function cardAt(index: number | null) {
  const card = cardElement(index);
  return card?.offsetParent ? card : null;
}

export function moveCursor(step: number) {
  const next = stepCursor(step);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (next !== null) cardAt(next)?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
}

export function cardStage(card: HTMLElement | null) {
  const stage = card?.querySelector<HTMLElement>('[data-part=stage]');
  if (!stage) return null;
  const r = stage.getBoundingClientRect();
  const top = stuckHead(stage)?.bottom ?? parseFloat(getComputedStyle(document.body).getPropertyValue('--chrome-top'));
  return r.width && r.bottom > top && r.top < innerHeight && r.right > 0 && r.left < innerWidth ? stage : null;
}

export function stuckHead(el: HTMLElement | null): { top: number; bottom: number } | null {
  const group = el?.isConnected ? el.closest('[data-part=group]') : null, head = group?.querySelector('[data-part=heading]');
  if (!group || !head) return null;
  const r = head.getBoundingClientRect(), style = getComputedStyle(head);
  if (r.top > parseFloat(style.top) + .5 || group.getBoundingClientRect().top >= r.top - .5) return null;
  const fade = parseFloat(style.getPropertyValue('--fade'));
  return { top: r.top + r.height * (Number.isFinite(fade) ? fade / 100 : 1), bottom: r.bottom };
}

let returnTimer: ReturnType<typeof setTimeout> | undefined;
export function ringCard(card: HTMLElement | null) {
  if (!card) return;
  clearTimeout(returnTimer);
  for (const animation of card.querySelector('[data-part=stage]')?.getAnimations() ?? []) if (animation instanceof CSSAnimation) animation.currentTime = 0;
  mark({ returned: Number(card.dataset.i) });
  returnTimer = setTimeout(() => mark({ returned: null }), 900);
}
export function stopRing() { clearTimeout(returnTimer); }
