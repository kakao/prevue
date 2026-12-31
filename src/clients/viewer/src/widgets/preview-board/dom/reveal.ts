import { drawnBoard, mark } from './board-state';
import { cardAt, cardElement } from './cards';

let pending: { file: string; fn: string | null } | null = null;
let revealed: number | null = null, revealedAt = 0;
let relayout = () => {};
let unpin = () => {};

export function onRelayout(run: () => void) { relayout = run; }
export function reveal(file: string, fn: string | null) { pending = { file, fn }; }
export function cancelReveal() { pending = null; }

export function applyReveal() {
  const { board, screen } = drawnBoard();
  if (!pending || pending.file !== board?.file || screen !== 'board') return;
  const { fn } = pending;
  pending = null;
  const first = fn && board.groups.find(group => group.name === fn)?.cards[0];
  const group = first && cardElement(first.index)?.closest<HTMLElement>('[data-part=group]');
  if (!group) return;
  mark({ cursor: first.index });
  revealed = first.index; revealedAt = performance.now();
  relayout();
  pin(group);
}

function pin(group: HTMLElement) {
  unpin();
  const go = () => {
    const top = parseFloat(getComputedStyle(document.body).getPropertyValue('--chrome-top')) + 8;
    scrollTo(0, Math.max(0, group.getBoundingClientRect().top + scrollY - top));
  };
  const lifetime = new AbortController(), { signal } = lifetime;
  const observer = new ResizeObserver(() => requestAnimationFrame(() => { if (!signal.aborted) go(); }));
  const timer = setTimeout(() => lifetime.abort(), 2000);
  signal.addEventListener('abort', () => { observer.disconnect(); clearTimeout(timer); });
  unpin = () => lifetime.abort();
  go();
  observer.observe(document.getElementById('cards')!);
  for (const type of ['wheel', 'touchmove', 'keydown']) addEventListener(type, unpin, { passive: true, signal });
}

export function stopReveal() { cancelReveal(); unpin(); revealed = null; }

export function returnCard(index: number | null) {
  const recent = performance.now() - revealedAt < 1000 ? revealed : null;
  revealed = null;
  return cardAt(recent ?? index);
}
