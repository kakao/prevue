import { describe, expect, it, vi } from 'vitest';
import { createMenus } from './menus';

const shown = (menus: ReturnType<typeof createMenus>) => (['zoom', 'device', 'orientation'] as const).filter(name => menus.get()[name]);

describe('createMenus', () => {
  it('shows either the device or the orientation menu', () => {
    const menus = createMenus();
    menus.open('device');
    menus.open('orientation');
    expect(shown(menus)).toEqual(['orientation']);
    menus.toggle('device');
    expect(shown(menus)).toEqual(['device']);
  });

  it('keeps the zoom menu independent of the other two', () => {
    const menus = createMenus();
    menus.open('device');
    menus.toggle('zoom', true);
    expect(shown(menus)).toEqual(['zoom', 'device']);
    expect(menus.get().zoomByKey).toBe(true);
    expect(menus.close('zoom')).toBe(true);
    expect(shown(menus)).toEqual(['device']);
  });

  it('reports whether there was a menu to close', () => {
    const menus = createMenus(), listener = vi.fn();
    menus.subscribe(listener);
    expect(menus.close('orientation')).toBe(false);
    menus.closeAll();
    expect(listener).not.toHaveBeenCalled();
    menus.open('zoom');
    menus.open('orientation');
    menus.closeAll();
    expect(shown(menus)).toEqual([]);
  });
});
