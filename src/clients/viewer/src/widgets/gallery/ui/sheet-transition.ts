import { motionMs, motionToken } from '../../../shared/ui/motion-token';
import { frames, shownAt, type Look } from '../model/morph';
import { sheetPosition, sheetSize } from '../model/sheet-place';
import { cardPart, flight, sheetPart, type Moving } from './sheet-flight';

export type SheetTransition = { turn(open: boolean): void; dispose(): void };

const fade: Look = p => ({ opacity: p });
const cardOf = (path: string) => document.querySelector<HTMLElement>(`#galleryView [data-path="${CSS.escape(path)}"] [data-gallery=card]`);
const onScreen = (r: DOMRect) => r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && r.width > 0;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function lockScroll() {
  const root = document.documentElement.style, body = document.body.style;
  const keep = [root.overflow, body.overflow, root.scrollbarGutter];
  root.scrollbarGutter = 'stable';
  root.overflow = body.overflow = 'hidden';
  return () => { [root.overflow, body.overflow, root.scrollbarGutter] = keep; };
}

export function startSheetTransition(layer: HTMLDialogElement, path: string, { onReady, onClosed }: { onReady(ready: boolean): void; onClosed(): void }): SheetTransition {
  const [panel, scrim, shade, flyers] = ['panel', 'scrim', 'shade', 'flyers'].map(name => sheetPart(layer, name)!);
  let runs: Animation[] = [], span = { from: 0, to: 1 }, hidden: HTMLElement[] = [], frame = 0;

  function place() {
    const card = cardOf(path)?.getBoundingClientRect(), view = { width: innerWidth, height: innerHeight };
    const { width, stage } = sheetSize(card?.width ?? 0, view);
    panel.style.width = `${width}px`;
    panel.style.setProperty('--stage-h', `${stage}px`);
    const { left, top } = sheetPosition(card, { width, height: panel.offsetHeight }, view);
    Object.assign(panel.style, { left: `${left}px`, top: `${top}px` });
  }

  function cancel() {
    pendingShots.disconnect();
    const ended = runs;
    runs = [];
    for (const a of ended) a.cancel();
    flyers.replaceChildren();
    for (const el of hidden) el.style.visibility = '';
    hidden = [];
  }

  function shown() {
    const timing = runs[0]?.effect?.getComputedTiming();
    return timing ? shownAt(span.from, span.to, timing.progress) : span.to;
  }

  function closed() {
    const card = cardOf(path);
    layer.style.visibility = 'hidden';
    layer.close();
    if (card) {
      card.style.visibility = '';
      cardPart(card, 'open')?.focus({ preventScroll: true });
    }
    onClosed();
  }

  function opened() {
    cancel();
    delete panel.dataset.morph;
    onReady(true);
  }

  function run(from: number, to: number) {
    cancel();
    span = { from, to };
    onReady(false);
    const card = cardOf(path);
    const morph = !!card && !reduced() && onScreen(card.getBoundingClientRect());
    if (morph) card.style.visibility = 'hidden';
    panel.dataset.morph = '';
    const moving: Moving[] = morph ? flight({ card, panel, layer: flyers, shade, pendingShots, hide(el) { el.style.visibility = 'hidden'; hidden.push(el); } }) : [[panel, fade]];
    moving.push([scrim, fade]);
    const timing: KeyframeAnimationOptions = { duration: motionMs('--duration-long3'), easing: motionToken('--easing-spring'), fill: 'both' };
    const mine = runs = moving.map(([el, look]) => el.animate(frames(from, to, look), timing));
    mine[0].finished.then(() => {
      if (runs === mine) (to ? opened : closed)();
    }, () => undefined);
  }

  const again = () => { if (runs.length) run(shown(), span.to); };
  const resize = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { place(); again(); });
  };
  const content = new MutationObserver(again);
  const pendingShots = new ResizeObserver(entries => {
    if (!runs.length || !entries.some(({ contentRect }) => contentRect.width && contentRect.height)) return;
    const { currentTime, playState } = runs[0];
    run(span.from, span.to);
    for (const animation of runs) {
      if (playState === 'paused') animation.pause();
      if (currentTime !== null) animation.currentTime = currentTime;
    }
  });

  const unlockScroll = lockScroll();
  layer.showModal();
  place();
  run(0, 1);
  addEventListener('resize', resize);
  content.observe(panel, { childList: true, attributeFilter: ['data-veil'] });
  content.observe(sheetPart(panel, 'stage')!, { childList: true });

  return {
    turn(open) {
      const to = open ? 1 : 0;
      if (to === span.to) return;
      const focused = document.activeElement;
      if (!open && focused instanceof HTMLElement && panel.contains(focused)) focused.blur();
      run(runs.length ? shown() : 1 - to, to);
    },
    dispose() {
      removeEventListener('resize', resize);
      cancelAnimationFrame(frame);
      content.disconnect();
      cancel();
      unlockScroll();
      const card = cardOf(path);
      if (card) card.style.visibility = '';
    },
  };
}
