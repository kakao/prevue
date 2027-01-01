import { createStore } from 'zustand/vanilla';

export type FileListFailure = 'index' | 'load';
export type Listing<T> = { ready: boolean; files: T[]; failure?: FileListFailure };
type State<T> = { ready: boolean; files: T[] | null; failure?: FileListFailure };

export function fileListMessage(failure: FileListFailure | undefined, ready: boolean) {
  if (failure) return failure === 'index' ? 'quickopen.indexFailed' : 'quickopen.loadFailed';
  return ready ? 'quickopen.none' : 'quickopen.loading';
}

export type FileListSource<T> = {
  subscribe(listener: () => void): () => void;
  getState(): State<T>;
  refresh(): void;
};

export function createPreviewFiles<T>(request: () => Promise<Listing<T>>) {
  const store = createStore<State<T>>(() => ({ ready: false, files: null }));
  let pending: Promise<Listing<T>> | undefined;
  let current: Listing<T> | undefined;

  function load() {
    if (pending) return pending;
    const next = request().catch((): Listing<T> => ({ ready: false, files: [], failure: 'load' }));
    pending = next;
    next.then(result => {
      if (pending !== next) return;
      pending = undefined;
      current = result.ready ? result : undefined;
      store.setState(result, true);
    });
    return next;
  }

  return {
    subscribe: store.subscribe,
    getState: store.getState,
    load,
    refresh() {
      pending = current = undefined;
      void load();
    },
    watchReady(show: (listing: Listing<T> | undefined) => void) {
      show(current);
      const stop = store.subscribe(() => show(current));
      if (!current) void load();
      return stop;
    },
    invalidate() { pending = current = undefined; },
    reset() {
      pending = current = undefined;
      store.setState(store.getInitialState(), true);
    },
  };
}
