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
      const action = acceptState(server.getState(), next, transitioning, retryPreparation);
      if (action === 'hold' || action === 'apply') server.setState({ latest: next, connection: null });
      else if (action === 'reattach-wait') server.setState({ latest: next });
      return action;
    },
    show() {
      display.setState(current => nextDisplay(server.getState(), current), true);
    },
    disconnect(connection: Connection) {
      const { latest } = server.getState();
      if (connection === 'lost') {
        const lastReceived = latest ? { boot: latest.boot, version: latest.version } : undefined;
        server.setState({ connection, latest: null, lastReceived });
      } else server.setState({ connection, restartFrom: latest?.boot });
    },
    reset() {
      server.setState(server.getInitialState(), true);
      display.setState(display.getInitialState(), true);
    },
  };
}
