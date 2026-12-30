import { createStore } from 'zustand/vanilla';
import type { SearchFile } from './match';

const REOPEN_WAIT_MS = 1500, RECENT = 20;

export type Opener = { isConnected: boolean; focus(options?: { preventScroll?: boolean }): void };
export type Choice = { path: string; fn: string | null };
export type OpenSteps = { revealing(): void; leaving(): void; failed(): void };
export type RecentFiles = { read(): string[]; write(paths: string[]): void };
type State = { open: boolean; asked: number; files: SearchFile[] | null; ready: boolean; recent: string[] };

export type QuickOpenModel = ReturnType<typeof createQuickOpen>;

export function createQuickOpen({ loadFiles, openPreview, recent }: {
  loadFiles(): Promise<{ ready: boolean; files: SearchFile[] }>;
  openPreview(choice: Choice, steps: OpenSteps): void;
  recent: RecentFiles;
}) {
  const store = createStore<State>(() => ({ open: false, asked: 0, files: null, ready: false, recent: [] }));
  let returnTo: Opener | null = null, activeFile: string | null = null;
  let loads = 0, attempt = 0, waiting = false;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;

  function disarm() {
    clearTimeout(closeTimer);
    closeTimer = undefined;
  }
  function remember(path: string) {
    const paths = [path, ...recent.read().filter(p => p !== path)].slice(0, RECENT);
    recent.write(paths);
    return paths;
  }
  async function load() {
    const n = ++loads;
    const next = await loadFiles().then(({ ready, files }) => ({ ready, files }), () => ({ ready: true, files: [] }));
    if (n === loads) store.setState(next);
  }
  function open(opener: Opener | null = null) {
    const { open, asked } = store.getState();
    if (open) { store.setState({ asked: asked + 1 }); return; }
    returnTo = opener;
    store.setState({ open: true, asked: asked + 1, recent: recent.read() });
    load();
  }
  function close(back = false) {
    disarm();
    waiting = false;
    if (!store.getState().open) return;
    const opener = returnTo;
    returnTo = null;
    store.setState({ open: false });
    if (back && opener?.isConnected) opener.focus({ preventScroll: true });
  }

  return {
    subscribe: store.subscribe,
    getState: store.getState,
    open,
    close,
    toggle(opener: Opener | null) { if (store.getState().open) close(true); else open(opener); },
    filesChanged() { if (store.getState().open) load(); },
    pick(choice: Choice) {
      if (waiting) return;
      const mine = ++attempt;
      waiting = true;
      remember(choice.path);
      openPreview(choice, {
        revealing: close,
        leaving() {
          disarm();
          closeTimer = setTimeout(close, REOPEN_WAIT_MS);
        },
        failed() {
          if (mine !== attempt || !waiting) return;
          waiting = false;
          disarm();
        },
      });
    },
    shown(file: string | null, blank: boolean) {
      if (file && file !== activeFile) {
        activeFile = file;
        const paths = remember(file);
        if (store.getState().open) store.setState({ recent: paths });
      }
      if (closeTimer !== undefined && !blank) close();
    },
    reset() {
      close();
      loads++;
      attempt++;
      activeFile = null;
      store.setState(store.getInitialState(), true);
    },
  };
}
