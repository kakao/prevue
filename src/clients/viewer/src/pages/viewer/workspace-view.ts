import type { HeaderView } from '../../widgets/workspace';
import { findCard, type DeviceInsets, type Size, type SystemUi, type ViewerState } from '../../entities/session';

export type WorkspaceView = { header: HeaderView; systemUi: SystemUi | null; deviceInsets: DeviceInsets | null; size: Size | null };

export function workspaceView(state: ViewerState | null): WorkspaceView | null {
  const focus = state?.screen === 'focus' ? state.focus : null;
  if (!state || !focus) return null;
  const tab = (state.tabs || []).find(tab => tab.active), card = findCard(state.board, state.board?.focus);
  return {
    header: { board: tab?.name ?? null, name: focus.name || focus.fn || focus.previewId, fn: focus.name ? focus.fn : null, tip: card?.title ?? tab?.title ?? focus.previewId },
    systemUi: focus.systemUi ?? null,
    deviceInsets: focus.deviceInsets ?? null,
    size: focus.size ?? null,
  };
}
