import { motionMs, motionToken } from '../runtime/motion';
import { flightFrames, parseCurve, rippleSteps } from './landing-math';
import type { Scene } from './scene';

export type Landing = { finished: Promise<void>; cancel(): void };

const DRAWER: readonly [number, number, number, number] = [.32, .72, 0, 1];

export function land(scene: Scene, stage: HTMLElement, { fast, reduced }: { fast: boolean; reduced: boolean }): Landing {
  const { host, image } = scene;
  const frame = host.querySelector<HTMLElement>('.prep-frame')!;
  const own = stage.closest<HTMLElement>('[data-part=card]')!;
  stage.scrollIntoView({ block: 'center', behavior: 'instant' });
  const shot = stage.querySelector<HTMLElement>('img:not([hidden]):not(.ghost)') ?? stage;
  const from = frame.getBoundingClientRect(), to = shot.getBoundingClientRect(), box = stage.getBoundingClientRect();
  const fly = reduced ? 0 : motionMs(fast ? '--duration-medium2' : '--duration-long3');
  const fade = motionMs('--duration-medium1');
  const handoff = fly * .2;
  const stagger = motionMs('--motion-stagger');
  const ease = motionToken('--easing-standard') || 'ease';
  const shift = motionToken('--motion-enter-shift') || '0px';
  const board: Animation[] = [];
  const mine: Animation[] = [];
  const play = (into: Animation[], el: Element, frames: Keyframe[], options: KeyframeAnimationOptions) => {
    const animation = into === mine ? scene.animate(el, frames, options) : el.animate(frames, options);
    into.push(animation);
    return animation;
  };

  const visible = (el: Element) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth; };
  const cx = to.left + to.width / 2, cy = to.top + Math.min(to.height, box.height) / 2;
  const delayOf = (el: Element) => {
    if (el === own) return Math.max(0, fly - handoff);
    const r = el.getBoundingClientRect();
    return fly * .5 + rippleSteps(Math.hypot(r.left + r.width / 2 - cx, r.top + r.height / 2 - cy), fast) * stagger;
  };
  const enter = (el: Element, delay: number) => play(board, el, [
    { opacity: 0, transform: reduced ? 'none' : `translateY(${shift}) scale(.97)` },
    { opacity: 1, transform: 'none' },
  ], { duration: reduced ? fade : motionMs('--duration-medium2'), delay: reduced ? 0 : delay, easing: ease, fill: 'backwards' });
  const cards = [...document.querySelectorAll<HTMLElement>('[data-part=card]')].filter(visible);
  cards.filter(el => el !== own).forEach(el => enter(el, delayOf(el)));
  document.querySelectorAll<HTMLElement>('[data-part=group]').forEach(group => {
    const head = group.querySelector('[data-part=heading]');
    const members = cards.filter(card => group.contains(card));
    if (head && members.length && visible(head)) enter(head, Math.min(...members.map(delayOf)));
  });
  if (reduced) enter(own, 0);
  else play(board, own, [{ opacity: 0, filter: 'blur(2px)' }, { opacity: 1, filter: 'blur(0px)' }],
    { duration: Math.max(1, handoff), delay: delayOf(own), easing: ease, fill: 'backwards' });

  const exit = { duration: fade, easing: ease, fill: 'forwards' as const };
  host.querySelectorAll('.loading-copy, .prep-pill, .prep-mark').forEach(el => play(mine, el, [{ opacity: 1 }, { opacity: 0 }], exit));
  play(mine, host, [{ backgroundColor: getComputedStyle(host).backgroundColor }, { backgroundColor: 'transparent' }], exit);
  if (reduced) play(mine, frame, [{ opacity: 1 }, { opacity: 0 }], exit);
  else {
    play(mine, image, [{ boxShadow: getComputedStyle(image).boxShadow }, { boxShadow: '0 0 0 0 transparent, 0 0 0 0 transparent' }], { duration: fly, easing: ease, fill: 'forwards' });
    const radius: [number, number] = [parseFloat(getComputedStyle(frame).borderTopLeftRadius) || 0, parseFloat(getComputedStyle(stage).borderTopLeftRadius) || 0];
    const frames = flightFrames({ from, to, visible: box.height, radius, spread: from.height }, parseCurve(motionToken('--easing-drawer')) ?? DRAWER);
    frame.style.transformOrigin = '0 0';
    play(mine, frame, frames, { duration: fly, easing: 'linear', fill: 'forwards' });
    play(mine, frame, [{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: 'blur(2px)' }], { duration: Math.max(1, handoff), delay: fly - handoff, easing: ease, fill: 'forwards' });
  }
  const finished = Promise.all([...board, ...mine].map(animation => animation.finished.catch(() => {}))).then(() => {});
  return { finished, cancel: () => board.forEach(animation => animation.cancel()) };
}
