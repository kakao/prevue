import { createStore } from '../../../shared/lib/store';

export type MenuName = 'zoom' | 'device' | 'orientation';
export type MenuView = Record<MenuName, boolean> & { zoomByKey: boolean };

const closed: MenuView = { zoom: false, device: false, orientation: false, zoomByKey: false };

export function createMenus(initial?: Partial<MenuView>) {
  const store = createStore<MenuView>({ ...closed, ...initial });
  function open(name: MenuName, byKey = false) {
    if (name === 'zoom') store.set({ zoom: true, zoomByKey: byKey });
    else store.set({ device: name === 'device', orientation: name === 'orientation' });
  }
  function close(name: MenuName) {
    if (!store.get()[name]) return false;
    store.set({ [name]: false });
    return true;
  }
  return {
    ...store,
    open,
    close,
    toggle(name: MenuName, byKey = false) { if (!close(name)) open(name, byKey); },
    closeAll() { store.set({ zoom: false, device: false, orientation: false }); },
  };
}
