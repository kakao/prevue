import { expect, it, vi } from 'vitest';
import { createWorkspaceStores, workspaceStores } from './view';

it('keeps menu actions and view changes local to one workspace', () => {
  const first = createWorkspaceStores({ loading: { on: true, failed: true }, menus: { zoom: true } });
  const second = createWorkspaceStores();
  const changed = vi.fn();
  second.menus.subscribe(changed);
  first.menus.open('device');
  first.zoomView.set({ pct: 200 });
  first.insetOverlayView.set({ on: true });
  expect(first.menus.get()).toMatchObject({ device: true, zoom: true });
  expect(changed).not.toHaveBeenCalled();
  for (const other of [second, workspaceStores]) {
    expect(other.menus.get()).toMatchObject({ device: false, zoom: false });
    expect(other.zoomView.get().pct).toBe(100);
    expect(other.loadingView.get()).toEqual({ on: false, failed: false });
    expect(other.insetOverlayView.get().on).toBe(false);
  }
});
