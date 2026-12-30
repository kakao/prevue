import { useCallback } from 'react';
import type { MenuName } from '../model/menus';
import { useWorkspaceStores } from './stores';

type OpenMenu = { name: MenuName; open: boolean; capture?: boolean; onOpen?(box: HTMLElement): void; onClosed(box: HTMLElement): void };

export function useOpenMenu({ name, open, capture = true, onOpen, onClosed }: OpenMenu) {
  const { menus } = useWorkspaceStores();
  return useCallback((box: HTMLElement | null) => {
    if (!box) return;
    if (!open) { onClosed(box); return; }
    const outside = (event: PointerEvent) => { if (!(event.target instanceof Node && box.contains(event.target))) menus.close(name); };
    addEventListener('pointerdown', outside, capture);
    onOpen?.(box);
    return () => removeEventListener('pointerdown', outside, capture);
  }, [menus, name, open, capture, onOpen, onClosed]);
}

export function moveFocus(event: { key: string; preventDefault(): void; stopPropagation(): void }, count: number, at: number) {
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return -1;
  event.preventDefault();
  event.stopPropagation();
  return event.key === 'Home' ? 0 : event.key === 'End' ? count - 1 : (at + (event.key === 'ArrowUp' ? -1 : 1) + count) % count;
}
