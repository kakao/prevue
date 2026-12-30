import { createStore } from 'zustand/vanilla';

export const drawer = createStore(() => ({ open: false }));
let followed: string | null = null;

export function closeRailDrawer() {
  if (!drawer.getState().open) return false;
  drawer.setState({ open: false });
  return true;
}
export const toggleDrawer = () => drawer.setState(({ open }) => ({ open: !open }));

export function followActiveTab(key: string | null, visible: boolean) {
  if (!visible || (followed !== null && followed !== key)) closeRailDrawer();
  followed = key;
}
