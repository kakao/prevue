import { createStore } from 'zustand/vanilla';

type Ready<T> = { status: 'ready'; files: T[] };
export type Listing<T> = Ready<T> | { status: 'loading' | 'indexFailed' | 'loadFailed'; files: null };
export type FileListStatus = Listing<unknown>['status'];

export const fileListMessage = {
  ready: 'quickopen.none',
  loading: 'quickopen.loading',
  indexFailed: 'quickopen.indexFailed',
  loadFailed: 'quickopen.loadFailed',
};

export function parseListing<T>(value: unknown): Listing<T> {
  if (value && typeof value === 'object' && 'files' in value && Array.isArray(value.files) && 'ready' in value) {
    if (value.ready === true && !('failure' in value)) return { ...value, status: 'ready', files: value.files };
    if (value.ready === false && !value.files.length) {
      if (!('failure' in value)) return { status: 'loading', files: null };
      if (value.failure === 'index') return { status: 'indexFailed', files: null };
    }
  }
  return { status: 'loadFailed', files: null };
}

export type FileListSource<T> = {
  subscribe(listener: () => void): () => void;
  getState(): Listing<T>;
  refresh(): void;
};

export function createPreviewFiles<T>(request: () => Promise<Listing<T>>) {
  const store = createStore<Listing<T>>(() => ({ status: 'loading', files: null }));
  let pending: Promise<Listing<T>> | undefined;
  let current: Ready<T> | undefined;

  function load() {
    if (pending) return pending;
    const next = request().catch((): Listing<T> => ({ status: 'loadFailed', files: null }));
    pending = next;
    next.then(result => {
      if (pending !== next) return;
      pending = undefined;
      current = result.status === 'ready' ? result : undefined;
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
    watchReady(show: (listing: Ready<T> | undefined) => void) {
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
