import { createStore } from 'zustand/vanilla';

type Listing<T> = { ready: boolean; files: T[] };
export type FileListSource<T> = {
  subscribe(listener: () => void): () => void;
  getState(): { ready: boolean; files: T[] | null };
  refresh(): void;
};

export function createPreviewFiles<T>(request: () => Promise<Listing<T>>) {
  const store = createStore<{ ready: boolean; files: T[] | null }>(() => ({ ready: false, files: null }));
  let pending: Promise<Listing<T>> | undefined;
  let current: Listing<T> | undefined;

  function load() {
    if (pending) return pending;
    const next = request();
    pending = next;
    next.then(result => {
      if (pending !== next) return;
      pending = undefined;
      current = result.ready ? result : undefined;
      store.setState(result, true);
    }, () => {
      if (pending !== next) return;
      pending = current = undefined;
      store.setState({ ready: true, files: [] }, true);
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
