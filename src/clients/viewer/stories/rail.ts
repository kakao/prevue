import { closeRailDrawer } from '../src/widgets/file-rail';

export function attachRail(node: HTMLDivElement | null) {
  if (!node) return;
  return () => {
    closeRailDrawer();
    document.body.classList.remove('rail-on', 'rail-drawer');
  };
}
