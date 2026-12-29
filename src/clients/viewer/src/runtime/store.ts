import { createSession } from '../entities/session';

export const $ = (id: string) => document.getElementById(id);

export const session = createSession();

export const store = {
  get st() { return session.connection() === 'lost' ? null : session.display.getState().state; },
  projectFiles: new Map<string, string[]>(),
};

export type Store<T> = { get(): T; set(next: Partial<T>): void; subscribe(listener: () => void): () => void };

export function createStore<T extends object>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if ((Object.keys(next) as Array<keyof T>).every(key => value[key] === next[key])) return;
      value = { ...value, ...next };
      for (const listener of listeners) listener();
    },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}
