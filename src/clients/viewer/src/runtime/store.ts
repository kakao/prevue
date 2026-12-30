import { createSession } from '../entities/session';

export { createStore, type Store } from '../shared/lib/store';

export const $ = (id: string) => document.getElementById(id);

export const session = createSession();

export const store = {
  get st() { return session.connection() === 'lost' ? null : session.display.getState().state; },
  projectFiles: new Map<string, string[]>(),
};
