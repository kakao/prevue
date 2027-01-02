import { awaitingBuild, type Connection, type ViewerState } from '../../../entities/session';

export type StatusKind = 'none' | 'busy' | 'idle' | 'over' | 'error';

function drawnKind(state: ViewerState): StatusKind {
  if (state.busy) return 'busy';
  if (!state.error && awaitingBuild(state)) return 'none';
  if (state.error || state.stale.length > 0 || state.board?.groups.some(group => group.failed)) return 'error';
  if (state.timing.some(part => part.over)) return 'over';
  return state.timing.some(part => part.head) ? 'idle' : 'none';
}

export function statusOf(state: ViewerState | null, connection: Connection | null): StatusKind {
  if (connection) return connection === 'lost' ? 'error' : 'busy';
  return state ? drawnKind(state) : 'none';
}
