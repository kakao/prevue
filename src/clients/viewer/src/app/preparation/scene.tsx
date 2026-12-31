import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { MessagesContext, type Messages } from '../../shared/i18n/context';
import { motionMs, motionToken } from '../runtime/motion';
import { bonesOf, CHIP, frameSize, NEUTRAL, roomOf, shapeOf, type Measure, type Shape, type Size } from './form';
import { PreparationMark, PreparationProgress, PreparationScene } from '../../pages/preparation';

// 외부: CDP가 React 요소를 값으로 받으면 열거 가능한 파이버 키를 따라가다 "Object reference chain is too long"으로 실패한다.
function hideReactKeys(element: Element) {
  for (const key of Object.keys(element)) if (key.startsWith('__react')) Object.defineProperty(element, key, { enumerable: false });
}

const PHASES = ['project', 'environment', 'render', 'drawn'];

export type SceneRequest = { phase?: string; started?: string | number; file?: string | null };
export type Scene = ReturnType<typeof mountScene>;

export function mountScene(messages: Messages, initial: SceneRequest, parent: HTMLElement = document.body) {
  const { phrase } = messages;
  const host = document.createElement('section');
  host.id = 'preparation';
  host.dataset.screen = 'loading';
  host.dataset.phase = initial.phase || 'environment';
  host.dataset.still = 'true';
  const root = createRoot(host);
  hideReactKeys(host);
  flushSync(() => root.render(<MessagesContext.Provider value={messages}>
    <div className="prep-stage">
      <PreparationScene />
      <PreparationProgress />
    </div>
    <PreparationMark />
  </MessagesContext.Provider>));
  if (!host.firstChild) throw Error('준비 장면은 React 커밋 밖에서 띄운다 — 커밋 안의 flushSync 는 그리지 않는다');
  const existing = parent === document.body ? document.getElementById('preparation') : null;
  const find = <T extends Element = HTMLElement>(selector: string) => host.querySelector<T>(selector)!;
  const image = find<HTMLImageElement>('.preview');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const lines = ['#headline', '#detail'].map(selector => ({ element: find(selector), text: '', animations: [] as Animation[] }));
  const bones = [...host.querySelectorAll<HTMLElement>('.prep-bones i')];
  const dots = [...host.querySelectorAll<HTMLElement>('.prep-dots i')];
  const started = Number(initial.started || Date.now());
  let phase: string | null = null, disposed = false, clock = 0;
  let picture: { size: Size; shape: Shape } | null = null;
  const animations = new Set<Animation>();
  let settle = requestAnimationFrame(() => { settle = requestAnimationFrame(() => { delete host.dataset.still; }); });

  function text(index: number, next: string) {
    const line = lines[index];
    if (line.text === next) return;
    line.animations.forEach(animation => animation.cancel());
    line.animations = [];
    const hadText = !!line.text;
    line.text = next;
    line.element.textContent = next;
    if (!reduced.matches && hadText) {
      const animation = line.element.animate([
        { opacity: 0, transform: index === 0 ? 'translateY(4px)' : 'none' },
        { opacity: 1, transform: 'none' },
      ], { duration: motionMs(index === 0 ? '--duration-medium2' : '--duration-short4'), easing: motionToken('--easing-decelerate') || 'ease' });
      line.animations.push(animation);
    }
  }

  function layout() {
    const known = phase === 'render' || phase === 'drawn' ? picture : null;
    const size = phase === 'project' ? CHIP : frameSize(known?.size ?? NEUTRAL, roomOf({ width: innerWidth, height: innerHeight }));
    host.style.setProperty('--frame-w', `${size.width}px`);
    host.style.setProperty('--frame-h', `${size.height}px`);
    if (known) { host.dataset.form = known.shape.form; host.dataset.flat = String(known.shape.flat); }
    else { delete host.dataset.form; delete host.dataset.flat; }
    bonesOf(known?.shape ?? null).forEach(({ box: [x, y, w, h, r], off }, i) => {
      const bone = bones[i];
      for (const [key, value] of Object.entries({ x, y, w, h, r })) bone.style.setProperty(`--${key}`, String(value));
      bone.dataset.off = String(off);
    });
  }

  function setPhase(next: string) {
    if (phase === next || disposed) return;
    phase = next;
    host.dataset.phase = next === 'drawn' ? 'render' : next;
    text(0, ({ project: phrase('prep.phase.project'), environment: phrase('prep.phase.environment'),
      render: phrase('prep.phase.render'), drawn: phrase('prep.phase.drawn') } as Record<string, string>)[next] || next);
    text(1, initial.file ? phrase('prep.next.file', { file: initial.file.split('/').pop() }) : phrase('prep.next.pick'));
    find('#now').textContent = ({ project: phrase('prep.now.project'), environment: phrase('prep.now.environment'),
      render: phrase('prep.now.render') } as Record<string, string>)[next] || '';
    layout();
    progress();
    syncClock();
  }

  function progress() {
    const step = PHASES.indexOf(phase ?? '');
    dots.forEach((dot, i) => { dot.dataset.on = String(i <= step); });
    find('.prep-pill').hidden = host.dataset.screen === 'failure';
    find('#clock').textContent = phrase('prep.clock', { s: Math.max(0, Math.floor((Date.now() - started) / 1000)) });
  }

  function syncClock() {
    const running = !disposed && !document.hidden && host.dataset.screen === 'loading';
    if (running && !clock) clock = window.setInterval(progress, 250);
    else if (!running && clock) { clearInterval(clock); clock = 0; }
  }

  function appearance() {
    host.dataset.theme = document.documentElement.dataset.theme || (dark.matches ? 'dark' : 'light');
    host.dataset.reduced = String(reduced.matches);
    if (reduced.matches) {
      lines.forEach(line => line.animations.forEach(animation => animation.cancel()));
      animations.forEach(animation => animation.finish());
    }
  }

  function fit(measure: Measure) {
    picture = { size: { width: measure.width, height: measure.height }, shape: shapeOf(measure) };
    layout();
  }

  function fail(reason: string) {
    host.dataset.screen = 'failure';
    host.dataset.interactive = 'false';
    text(0, phrase('prep.failed'));
    text(1, reason);
    find('.failure-help').hidden = false;
    progress();
    syncClock();
  }

  function animate(element: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
    const animation = element.animate(frames, options);
    animations.add(animation);
    animation.finished.catch(() => {}).finally(() => animations.delete(animation));
    return animation;
  }

  const observer = new MutationObserver(appearance);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  reduced.addEventListener('change', appearance);
  dark.addEventListener('change', appearance);
  document.addEventListener('visibilitychange', syncClock);
  addEventListener('resize', layout);
  appearance(); setPhase(initial.phase || 'environment');
  const spinMs = motionMs('--duration-long3');
  if (spinMs > 0) host.style.setProperty('--spin-offset', `${-(Math.max(0, Date.now() - started) % spinMs)}ms`);
  if (existing) existing.replaceWith(host);
  else parent.append(host);
  return { host, image, setPhase, fit, fail, reduced,
    reveal(fast: boolean, still: boolean) {
      setPhase('drawn');
      host.dataset.screen = 'drawn';
      host.dataset.interactive = 'true';
      const bloom = !fast && !still;
      host.dataset.reveal = bloom ? 'bloom' : 'fade';
      const duration = motionMs(bloom ? '--duration-long4' : '--duration-medium1');
      const ease = motionToken('--easing-standard') || 'ease';
      animate(find('.prep-bones'), [{ opacity: 1 }, { opacity: 0 }], { duration: duration * .8, delay: duration * .15, easing: ease, fill: 'backwards' });
      animate(find('.prep-panel'), [{ opacity: 1 }, { opacity: 0 }], { duration: duration * .8, delay: duration * .15, easing: ease, fill: 'backwards' });
      if (bloom) animate(image, [{ '--bloom': '0%', filter: 'blur(14px)', scale: '.985' }, { '--bloom': '160%', filter: 'blur(0px)', scale: '1' }], { duration, easing: ease, fill: 'backwards' });
      else animate(image, [{ opacity: 0, filter: 'blur(4px)' }, { opacity: 1, filter: 'blur(0px)' }], { duration, easing: ease, fill: 'backwards' });
      image.tabIndex = 0; image.setAttribute('role', 'button'); image.setAttribute('aria-label', phrase('prep.openBoard'));
      progress();
      syncClock();
      return duration;
    },
    animate,
    destroy() {
      disposed = true;
      cancelAnimationFrame(settle); clearInterval(clock); observer.disconnect();
      lines.forEach(line => line.animations.forEach(animation => animation.cancel()));
      animations.forEach(animation => animation.cancel());
      document.removeEventListener('visibilitychange', syncClock);
      removeEventListener('resize', layout);
      reduced.removeEventListener('change', appearance); dark.removeEventListener('change', appearance);
      host.remove();
      queueMicrotask(() => root.unmount());
    },
  };
}
