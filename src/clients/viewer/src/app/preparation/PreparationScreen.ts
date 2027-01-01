import { picture } from '../runtime/pictures';
import { access, query as pageQuery, preparationStatus } from '../runtime/access';
import { motionMs } from '../runtime/motion';
import { serverText, phrase } from '../runtime/strings';
import type { Card, ViewerState } from '../../entities/session';
import { createScene } from './entry-scene';
import { land } from './landing';

export type Preparation = { canResume(state: ViewerState): boolean; update(state: ViewerState): void; fail(reason: string): void };
type Chosen = { card: Card; stage: HTMLElement; distance: number };
export function prepareViewer(viewer: HTMLElement, signal: AbortSignal): Preparation | null {
  const query = pageQuery();
  if (!query.has('prepare') || location.hash === '#ready') return null;
  const request = Object.fromEntries(query);
  const scene = createScene(request);
  const content = [...viewer.querySelectorAll<HTMLElement>('header, #rail, main, #staleBar')];
  let active = true, ready = false, key: string | null = null, latest: ViewerState | null = null, selection: Chosen | null = null, leaving = false;
  let timers: number[] = [], revision = 0;
  let failed = false;
  let failedGen: number | null = null;
  let fast = false;
  let landing: (() => void) | null = null;
  const failureRequest = new AbortController();
  const waiting = new Map<number, () => void>();
  const nextFrame = () => new Promise<void>(resolve => {
    if (!active) return resolve();
    const frame = requestAnimationFrame(() => { waiting.delete(frame); resolve(); });
    waiting.set(frame, resolve);
  });
  const boardKey = (s: ViewerState | null) => s?.board ? JSON.stringify([s.board.file, s.board.gen, s.board.groups.flatMap(g => g.cards.map(c => [c.previewId, c.imageUrl]))]) : null;
  const schedule = (fn: () => void, ms: number) => { timers.push(window.setTimeout(fn, ms)); };

  function block(on: boolean) {
    document.body.classList.toggle('preparing', on);
    content.forEach(element => {
      element.inert = on;
      if (on) element.setAttribute('aria-hidden', 'true');
      else element.removeAttribute('aria-hidden');
    });
  }

  function dispose() {
    if (!active) return;
    active = false; revision++;
    failureRequest.abort();
    timers.forEach(clearTimeout);
    landing?.(); landing = null;
    waiting.forEach((resolve, frame) => { cancelAnimationFrame(frame); resolve(); });
    waiting.clear();
    scene.destroy(); block(false);
    document.documentElement.classList.remove('preparation-cover');
    document.removeEventListener('keydown', keyboard, true);
    document.removeEventListener('pointerdown', pointer, true);
    document.removeEventListener('wheel', pointer, true);
    signal.removeEventListener('abort', dispose);
    if (signal.aborted) return;
    const url = new URL(location.href);
    ['prepare', 'started', 'id', 'file', 'phase', 'preparationStatus'].forEach(name => url.searchParams.delete(name));
    if (access) url.hash = 'ready';
    history.replaceState(null, '', url);
  }
  function finish(immediate = false) {
    if (!active || !ready) return;
    if (immediate || !selection) { dispose(); return; }
    if (leaving) return;
    leaving = true;
    timers.forEach(clearTimeout); timers = [];
    document.documentElement.classList.remove('preparation-cover');
    const flight = land(scene, selection.stage, { fast, reduced: scene.reduced.matches });
    landing = flight.cancel;
    flight.finished.then(dispose, dispose);
  }

  function keyboard(event: KeyboardEvent) {
    if (ready && ['Enter', ' '].includes(event.key)) {
      event.preventDefault(); event.stopImmediatePropagation(); finish(true);
    }
  }
  function pointer() { if (ready) finish(true); }

  function fail(reason: string) {
    if (!active || ready) return;
    failed = true;
    failedGen = latest?.board?.gen ?? null;
    revision++; key = null;
    scene.fail(reason);
  }

  async function watchFailure() {
    if (!active || ready || !/^http:\/\/127\.0\.0\.1:\d+\/preparation\/[a-f0-9]{32}$/.test(request.preparationStatus || '')) return;
    try {
      const response = await preparationStatus(request.preparationStatus, failureRequest.signal);
      const state = await response.json();
      if (state.id !== request.id) return;
      if (state.phase === 'failure') { fail(state.errorKey ? phrase(state.errorKey) : state.error); return; }
      if (state.finished) return;
    } catch { if (!active || ready) return; }
    schedule(watchFailure, 300);
  }

  function center(s: ViewerState, rendered: boolean): Chosen | null {
    const cards = s.board?.groups.flatMap(group => group.cards) || [];
    const stages = cards.map(card => ({ card, stage: document.querySelector<HTMLElement>(`[data-part=card][data-i="${card.index}"] [data-part=stage]`) }))
      .filter((item): item is { card: Card; stage: HTMLElement } => !!item.stage?.offsetWidth && (!rendered || !!(item.card.ok && item.card.imageUrl)));
    if (!stages.length) return null;
    const bounds = stages.map(item => item.stage.getBoundingClientRect());
    const x = (Math.min(...bounds.map(r => r.left)) + Math.max(...bounds.map(r => r.right))) / 2;
    const y = (Math.min(...bounds.map(r => r.top)) + Math.max(...bounds.map(r => r.bottom))) / 2;
    return stages.reduce<Chosen | null>((best, item, i) => {
      const r = bounds[i], distance = Math.hypot(r.x + r.width / 2 - x, r.y + r.height / 2 - y);
      return !best || distance < best.distance ? { ...item, distance } : best;
    }, null);
  }

  async function present(s: ViewerState, turn: number) {
    await nextFrame(); await nextFrame();
    if (!active || turn !== revision) return;
    const chosen = center(s, true);
    if (!chosen) { fail(phrase('prep.image.missing')); return; }
    const decoded = new Image();
    try { decoded.src = await picture(chosen.card.imageUrl!); await decoded.decode(); }
    catch { if (active && turn === revision) fail(phrase('prep.image.unreadable')); return; }
    if (!active || turn !== revision || boardKey(latest) !== boardKey(s)) return;
    selection = chosen;
    scene.image.src = decoded.src;
    scene.image.dataset.index = String(chosen.card.index);
    scene.image.alt = chosen.card.title;
    scene.fit(chosen.card.widthDp && chosen.card.heightDp
      ? { width: chosen.card.widthDp, height: chosen.card.heightDp, unit: 'dp' }
      : { width: decoded.naturalWidth, height: decoded.naturalHeight, unit: 'px' });
    fast = Date.now() - Number(request.started) < 1500;
    scene.host.dataset.tempo = fast ? 'fast' : 'normal';
    const still = scene.reduced.matches;
    const shown = scene.reveal(fast, still);
    ready = true; block(false);
    schedule(() => finish(), shown + (fast || still ? 0 : motionMs('--duration-medium1')));
  }

  block(true);
  document.documentElement.classList.add('preparation-cover');
  document.addEventListener('keydown', keyboard, true);
  document.addEventListener('pointerdown', pointer, true);
  document.addEventListener('wheel', pointer, { capture: true, passive: true });
  signal.addEventListener('abort', dispose, { once: true });
  watchFailure();
  const changedFile = (s: ViewerState) => !!request.file && !!s.board && s.board.file !== request.file;
  const canResume = (s: ViewerState) => active && failed && !!s.board && (changedFile(s) || s.board.gen !== failedGen);
  return {
    canResume,
    update(s) {
      if (!active) return;
      latest = s;
      if (changedFile(s) || canResume(s)) { dispose(); return; }
      if (failed) return;
      const next = boardKey(s);
      if (ready && (next !== key || s.screen !== 'board')) { dispose(); return; }
      if (ready) return;
      if (s.error) { fail(serverText(s.error)); return; }
      if (!request.file && s.header.repo && s.screen === 'empty') { dispose(); return; }
      if (s.screen === 'focus' && s.focus?.imageUrl && !s.busy) { dispose(); return; }
      if (!s.board) return;
      if (!s.board.groups.length && s.stale.length) { dispose(); return; }
      scene.setPhase('render');
      const model = center(s, false);
      if (model?.card.widthDp && model.card.heightDp && !ready) scene.fit({ width: model.card.widthDp, height: model.card.heightDp, unit: 'dp' });
      const cards = s.board.groups.flatMap(group => group.cards);
      if (s.busy || !cards.length || cards.some(card => !card.rendered || card.stale)) return;
      const broken = cards.find(card => card.ok === false);
      if (broken) { fail(serverText(broken.failure) || phrase('prep.render.failed')); return; }
      if (next === key) return;
      key = next;
      const turn = ++revision;
      present(s, turn).catch(error => { if (active && turn === revision) fail(error.message); });
    },
    fail,
  };
}
