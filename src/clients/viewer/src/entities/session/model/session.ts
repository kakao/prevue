import { createStore } from 'zustand/vanilla';
import { acceptState, nextDisplay, type Connection, type Display, type Server } from './decision';
import type { ViewerState } from './state';

export function createSession() {
  const server = createStore<Server>(() => ({ latest: null, connection: null }));
  const display = createStore<Display>(() => ({ state: null, statusState: null, resize: null, draw: 0 }));
  return {
    server: { subscribe: server.subscribe, getState: server.getState },
    display: { subscribe: display.subscribe, getState: display.getState },
    connection: () => server.getState().connection,
    receive(next: ViewerState, transitioning: boolean, retryPreparation = false) {
      const current = server.getState();
      const retry = current.connection === 'lost' && retryPreparation;
      const previous = retry ? { latest: display.getState().state, connection: null } : current;
      const action = acceptState(previous, next, transitioning);
      if (action === 'hold' || action === 'apply') server.setState({ latest: next, connection: null });
      else if (action === 'reattach-wait') server.setState({ latest: next });
      return action;
    },
    show() {
      display.setState(current => nextDisplay(server.getState(), current), true);
    },
    disconnect(connection: Connection) {
      if (connection === 'lost') server.setState({ connection, latest: null });
      else server.setState({ connection, restartFrom: server.getState().latest?.boot });
    },
    reset() {
      server.setState(server.getInitialState(), true);
      display.setState(display.getInitialState(), true);
    },
  };
}
