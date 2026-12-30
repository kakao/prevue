import type { Focus, ViewerState } from './state';

const tabOf = (s: ViewerState) => (s.tabs || []).find(tab => tab.active)?.key ?? null;

type Transition =
  | { kind: 'tab'; direction: number }
  | { kind: 'morph-in' | 'morph-out' | 'crossfade' | 'draw' };

export function transitionOf(prev: ViewerState | null, next: ViewerState): Transition {
  if (!prev) return { kind: 'draw' };
  const fromTab = tabOf(prev), toTab = tabOf(next);
  if (fromTab && toTab && fromTab !== toTab) {
    const index = prev.tabs.findIndex(tab => tab.key === toTab);
    const fromIndex = prev.tabs.findIndex(tab => tab.key === fromTab);
    const toIndex = index < 0 ? prev.tabs.length : index;
    return { kind: 'tab', direction: Math.sign(toIndex - fromIndex) };
  }
  if (prev.screen === 'board' && next.screen === 'focus') return { kind: 'morph-in' };
  if (prev.screen === 'focus' && next.screen === 'board') return { kind: 'morph-out' };
  if (prev.screen === 'focus' && next.screen === 'focus' && prev.board && next.board && prev.board.focus !== next.board.focus) {
    return { kind: 'crossfade' };
  }
  return { kind: 'draw' };
}

const insetScope = (s: ViewerState | null) =>
  s?.screen === 'focus' && s.focus?.interactive ? `${tabOf(s)} ${s.board?.focus ?? ''} ${s.focus.previewId}` : null;

export function insetScopeChanged(prev: ViewerState | null, next: ViewerState): boolean {
  return insetScope(prev) !== insetScope(next);
}

export type ResizeStatus = { id: string; stream: string | null; image: string };

export function resizeStatusOf(before: Focus | null | undefined, after: Focus | null): ResizeStatus | null {
  if (!before?.interactive || !after?.interactive || before.previewId !== after.previewId) return null;
  if (JSON.stringify(before.size) === JSON.stringify(after.size)) return null;
  return { id: after.previewId, stream: before.streamUrl, image: before.imageUrl };
}

export function statusHeld(s: ViewerState, resize: ResizeStatus | null): boolean {
  if (!resize || !s.focus?.interactive || s.error || s.screen !== 'focus' || s.focus.previewId !== resize.id) return false;
  return s.busy || !s.focus.streamUrl || (s.focus.streamUrl === resize.stream && s.focus.imageUrl === resize.image);
}

export function receiveDecision(s: ViewerState, boot: string | null | undefined, restarting: boolean) {
  if (restarting) {
    if (s.boot === boot) return 'ignore';
    const settled = !s.busy && !(s.board?.groups || []).some(group => group.cards.some(card => !card.rendered));
    return settled ? 'reattach-reload' : 'reattach-wait';
  }
  return boot && s.boot !== boot ? 'reload' : 'apply';
}

export type Connection = 'lost' | 'restarting';
export type Server = {
  latest: ViewerState | null;
  connection: Connection | null;
  restartFrom?: string;
  lastReceived?: Pick<ViewerState, 'boot' | 'version'>;
};
export type Display = { state: ViewerState | null; statusState: ViewerState | null; resize: ResizeStatus | null; draw: number };

export function focusTarget(s: ViewerState) {
  return JSON.stringify([tabOf(s), s.board?.file, s.board?.focus, s.focus?.previewId]);
}

export function sameTarget(before: ViewerState, after: ViewerState | null) {
  return !!after && before.screen === after.screen && focusTarget(before) === focusTarget(after);
}

export function acceptState(server: Server, next: ViewerState, transitioning: boolean, retryPreparation: boolean) {
  const { connection, restartFrom } = server;
  if (connection === 'lost' && !retryPreparation) return 'ignore';
  const latest = server.latest ?? server.lastReceived;
  if (latest && latest.boot === next.boot && next.version <= latest.version) return 'ignore';
  const restarting = connection === 'restarting';
  const action = receiveDecision(next, restarting ? restartFrom : latest?.boot, restarting);
  if (action !== 'apply') return action;
  return transitioning ? 'hold' : 'apply';
}

export function nextDisplay({ latest, connection }: Server, current: Display): Display {
  if (connection || !latest || current.state === latest) return current;
  const resize = current.state && !current.state.error && sameTarget(current.state, latest)
    ? resizeStatusOf(current.state.focus, latest.focus) ?? current.resize
    : null;
  const held = statusHeld(latest, resize);
  return {
    state: latest,
    statusState: held && current.statusState ? current.statusState : latest,
    resize: held ? resize : null,
    draw: current.draw + 1,
  };
}
