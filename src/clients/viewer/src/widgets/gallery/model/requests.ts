import { viewOf, type CardAnswer, type CardView, type PreviewFile } from './cards';

const LOADING: CardView = { status: 'loading' };

export type CardRequests = ReturnType<typeof createCardRequests>;

export function createCardRequests(ask: (path: string) => Promise<CardAnswer | null>) {
  const files = new Map<string, PreviewFile>();
  const answers = new Map<string, { mtime: number; view: CardView }>();
  const cachedViews = new WeakMap<CardAnswer, CardView>();
  const brokenCache = new Map<string, string>();
  const askedTwice = new Map<string, number>();
  const visible = new Set<string>();
  const listeners = new Set<() => void>();
  let urgent: string | null = null, paused = false, running = false, lifetime = 0;

  function cached({ path, shots }: PreviewFile) {
    if (!shots) return null;
    let view = cachedViews.get(shots);
    if (!view) cachedViews.set(shots, view = viewOf(shots));
    return view.status === 'done' && view.image.url === brokenCache.get(path) ? null : view;
  }

  function get(path: string): CardView {
    const file = files.get(path);
    if (!file) return LOADING;
    const answer = answers.get(path);
    return cached(file) ?? (answer?.mtime === file.mtime ? answer.view : LOADING);
  }

  const waiting = (path: string) => files.has(path) && get(path) === LOADING;

  function next() {
    if (urgent && waiting(urgent)) return urgent;
    if (!paused) for (const path of files.keys()) if (visible.has(path) && waiting(path)) return path;
    return null;
  }

  function pump() {
    const path = running ? null : next();
    if (!path) return;
    const { mtime } = files.get(path)!, asked = lifetime;
    if (path === urgent) urgent = null;
    running = true;
    ask(path).then(viewOf, () => viewOf(null)).then(view => {
      if (asked !== lifetime) return;
      running = false;
      if (files.get(path)?.mtime === mtime) {
        answers.set(path, { mtime, view });
        if (urgent === path) urgent = null;
        emit();
      }
      pump();
    });
  }

  const emit = () => { for (const listener of listeners) listener(); };
  const changed = () => { emit(); pump(); };

  return {
    get,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    show(path: string) { visible.add(path); pump(); },
    hide(path: string) { visible.delete(path); },
    first(path: string) { urgent = waiting(path) ? path : null; pump(); },
    pause(on: boolean) { paused = on; pump(); },
    update(list: PreviewFile[], retryFailed = false) {
      files.clear();
      for (const file of list) files.set(file.path, file);
      for (const [path, { mtime, view }] of answers) {
        if (files.get(path)?.mtime !== mtime || (retryFailed && view.status === 'error')) answers.delete(path);
      }
      changed();
    },
    lost(path: string, url: string) {
      const file = files.get(path), view = get(path);
      if (!file || view.status !== 'done' || view.image.url !== url) return;
      if (cached(file)) brokenCache.set(path, url);
      else if (askedTwice.get(path) === file.mtime) return;
      else { askedTwice.set(path, file.mtime); answers.delete(path); }
      changed();
    },
    reset() {
      lifetime++;
      running = paused = false;
      urgent = null;
      for (const kept of [files, answers, brokenCache, askedTwice, visible]) kept.clear();
    },
  };
}
