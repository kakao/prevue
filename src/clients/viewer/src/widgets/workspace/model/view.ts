import { createStore } from '../../../shared/lib/store';
import { createMenus, type MenuView } from './menus';

export type ZoomView = { pct: number; real: boolean; atFit: boolean; disabled: boolean };
export type LoadingView = { on: boolean; failed: boolean };
export type InsetOverlayView = { on: boolean };

export type WorkspaceInitial = { zoom?: ZoomView; loading?: LoadingView; insets?: InsetOverlayView; menus?: Partial<MenuView> };

export function createWorkspaceStores(initial: WorkspaceInitial = {}) {
  return {
    menus: createMenus(initial.menus),
    zoomView: createStore<ZoomView>(initial.zoom ?? { pct: 100, real: false, atFit: true, disabled: false }),
    loadingView: createStore<LoadingView>(initial.loading ?? { on: false, failed: false }),
    insetOverlayView: createStore<InsetOverlayView>(initial.insets ?? { on: false }),
  };
}

export const workspaceStores = createWorkspaceStores();
export const { menus, zoomView, loadingView, insetOverlayView } = workspaceStores;
