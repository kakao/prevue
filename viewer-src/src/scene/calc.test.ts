import { describe, expect, it } from 'vitest';
import { DEVICES, type DeviceEntry } from '../runtime/devices';
import { P, Tw, Val, bezier, camBox, devSel, dims, holdSize, isOpen, padsOf, plateOf, springOf, swapBlurAt, turnOf, turnR, lookOf, endsOf } from './calc';
import type { Dev, Plain } from './types';

const dev = (id: string, over: Partial<Dev> = {}): Dev => ({
  sel: id, kind: 'device', dev: id, folded: false, rot: false, right: false, orientation: 'portrait', angle: 0, mirrored: false,
  name: DEVICES[id].name, short: DEVICES[id].short, w: DEVICES[id].open.w, h: DEVICES[id].open.h, img: null, ...over,
});
const plain: Plain = { sel: 'phone', kind: 'preset', name: 'Phone', w: 411, h: 891, img: null };

describe('turnOf', () => {
  it('keeps a tall panel upright and turns it a quarter left when rotated', () => {
    expect(turnOf({ w: 400, h: 900 }, false, false)).toEqual({ orientation: 'portrait', angle: 0, mirrored: false });
    expect(turnOf({ w: 400, h: 900 }, true, false)).toEqual({ orientation: 'landscape-left', angle: -90, mirrored: true });
    expect(turnOf({ w: 400, h: 900 }, true, true)).toEqual({ orientation: 'landscape-right', angle: 90, mirrored: false });
  });

  it('treats a wide panel as landscape until rotated', () => {
    expect(turnOf({ w: 900, h: 700 }, false, false)).toEqual({ orientation: 'landscape-left', angle: 0, mirrored: false });
    expect(turnOf({ w: 900, h: 700 }, true, false)).toEqual({ orientation: 'portrait', angle: 90, mirrored: false });
    expect(turnOf({ w: 900, h: 700 }, true, true)).toEqual({ orientation: 'landscape-right', angle: 180, mirrored: true });
  });
});

describe('devSel', () => {
  it('names the posture that turnOf reads back', () => {
    for (const [id, folded] of [['pixel9', false], ['fold8', false], ['fold8', true]] as const) {
      const panel = DEVICES[id][folded ? 'cover' : 'open']!;
      for (const orientation of ['portrait', 'landscape-left', 'landscape-right']) {
        const sel = devSel(dev(id), folded, orientation);
        const [, state, ...turns] = sel.split(':');
        expect(state).toBe(folded ? 'cover' : 'open');
        expect(turnOf(panel, turns.includes('rot'), turns.includes('right')).orientation).toBe(orientation);
      }
    }
  });

  it('adds no turn for the natural orientation of the panel', () => {
    expect(devSel(dev('pixel9'), false, 'portrait')).toBe('pixel9:open');
    expect(devSel(dev('fold8'), false, 'landscape-left')).toBe('fold8:open');
  });
});

describe('device posture', () => {
  it('is open only for an unfolded foldable', () => {
    expect(isOpen(dev('fold8'))).toBe(true);
    expect(isOpen(dev('fold8', { folded: true }))).toBe(false);
    expect(isOpen(dev('pixel9'))).toBe(false);
    expect(isOpen(plain)).toBe(false);
  });

  it('pads the shell by bezel across and ends along, swapped when rotated', () => {
    const lk = lookOf(dev('pixel9')), side = 2 * lk.bezel * P.shellK, end = 2 * endsOf(lk) * P.shellK;
    expect(padsOf(dev('pixel9'))).toEqual([side, end]);
    expect(padsOf(dev('pixel9', { rot: true }))).toEqual([end, side]);
    expect(padsOf(plain)).toEqual([0, 0]);
  });

  it('lays a plate on its side when the device hinges along the height', () => {
    const d = { ...DEVICES.fold8, plate: { thickness: 28, gap: 2, axis: 'height' } } as DeviceEntry;
    expect(plateOf(d, 'open')).toEqual({ w: DEVICES.fold8.open.h, h: DEVICES.fold8.open.w });
    expect(plateOf(DEVICES.fold8, 'open')).toBe(DEVICES.fold8.open);
  });

  it('prints rounded dp sizes', () => {
    expect(dims({ w: 411.43, h: 923.5 })).toBe('411×924');
  });
});

describe('turnR', () => {
  it('moves the corner radii one place per quarter turn, either way', () => {
    const r: [number, number, number, number] = [1, 2, 3, 4];
    expect(turnR(r, 1)).toEqual([4, 1, 2, 3]);
    expect(turnR(r, 4)).toEqual(r);
    expect(turnR(r, -1)).toEqual([2, 3, 4, 1]);
  });
});

describe('camBox', () => {
  const cam = { w: 20, h: 10, y: 5, rad: 5 };

  it('centres the camera across the top edge, scaled', () => {
    expect(camBox(100, 200, false, cam, 2)).toMatchObject({ left: 80, top: 10, width: 40, height: 20, on: true, lens: 0 });
  });

  it('follows the panel through a quarter turn', () => {
    expect(camBox(100, 200, true, cam, 1)).toMatchObject({ left: 185, top: 40, width: 10, height: 20 });
  });

  it('flattens the corners that touch the panel edge', () => {
    const touching = camBox(100, 200, false, { w: 20, h: 10, y: 0, rad: 5, flat: 1 }, 1);
    expect(touching.corners).toBe('0px 0px 5px 5px');
  });

  it('is off when the scaled camera is thinner than half a pixel', () => {
    expect(camBox(100, 200, false, { w: 0.2, h: 10, y: 0 }, 1).on).toBe(false);
  });
});

describe('springs and tweens', () => {
  it('limits the spring frequency and damping', () => {
    expect(springOf(0, 0)).toEqual({ w0: 2 * Math.PI / 0.05, z: 1 });
    expect(springOf(1, 2).z).toBeCloseTo(0.05);
  });

  it('settles a value at its target and keeps its position when retargeted', () => {
    const v = new Val(0);
    v.set(100, springOf(0.45, 0), 0);
    expect(v.at(0)).toBe(0);
    const mid = v.at(150);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(100);
    v.set(50, springOf(0.45, 0), 150);
    expect(v.at(150)).toBeCloseTo(mid);
    expect(v.done(5000)).toBe(true);
    expect(v.at(5000)).toBeCloseTo(50);
  });

  it('delays a resting value but not a moving one', () => {
    const v = new Val(0);
    v.set(10, springOf(0.45, 0), 0, 200);
    expect(v.at(100)).toBe(0);
    const w = new Val(0);
    w.set(10, springOf(0.45, 0), 0);
    const moving = w.at(50);
    w.set(20, springOf(0.45, 0), 50, 200);
    expect(w.at(100)).not.toBeCloseTo(moving);
  });

  it('tweens from where it is to the new end over the duration', () => {
    const t = new Tw(0, k => k);
    t.to(10, 100, 0);
    expect(t.at(50)).toBe(5);
    t.to(0, 100, 50);
    expect(t.at(50)).toBe(5);
    expect(t.at(150)).toBe(0);
    expect(t.done(150)).toBe(true);
  });

  it('eases a bezier from 0 to 1 without going back', () => {
    const ease = bezier(0.2, 0, 0, 1);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    let last = 0;
    for (let x = 0.05; x < 1; x += 0.05) { const y = ease(x); expect(y).toBeGreaterThanOrEqual(last); last = y; }
  });
});

describe('image swap', () => {
  it('blurs most at the middle of the swap and ends sharp', () => {
    expect(swapBlurAt(0)).toBe(0);
    expect(swapBlurAt(0.5)).toBe(P.swapBlur);
    expect(swapBlurAt(1)).toBe(0);
  });

  it('keeps the dp size unless the image must cover the frame', () => {
    const spec = { url: '', dpW: 100, dpH: 200, edge: '' };
    expect(holdSize(spec, { w: 300, h: 300 }, false)).toEqual({ w: 100, h: 200 });
    expect(holdSize(spec, { w: 300, h: 300 }, true)).toEqual({ w: 300, h: 600 });
  });
});
