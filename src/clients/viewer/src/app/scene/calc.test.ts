import { cameraSlots } from '../../shared/lib/scene-parts';
import { describe, expect, it } from 'vitest';
import { DEVICES } from '../runtime/devices';
import { P, Tw, Val, bezier, camBox, devSel, holdSize, padsOf, springOf, swapBlurAt, turnOf, turnR } from './calc';
import type { Dev, Plain } from './types';

const dev = (id: string, over: Partial<Dev> = {}): Dev => ({
  sel: id, kind: 'device', dev: id, folded: false, rot: false, right: false, orientation: 'portrait', angle: 0, mirrored: false,
  name: DEVICES[id].name, short: DEVICES[id].short, w: DEVICES[id].open.w, h: DEVICES[id].open.h, img: null, ...over,
});
const plain: Plain = { sel: '411x891', kind: 'dp', w: 411, h: 891, img: null };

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
        const [name, ...flags] = devSel(dev(id), folded, orientation).split('-');
        expect(name).toBe(id);
        expect(flags.includes('folded')).toBe(folded);
        expect(turnOf(panel, flags.includes('land'), flags.includes('right')).orientation).toBe(orientation);
      }
    }
  });

  it('adds no turn for the natural orientation of the panel', () => {
    expect(devSel(dev('pixel9'), false, 'portrait')).toBe('pixel9');
    expect(devSel(dev('fold8'), false, 'landscape-left')).toBe('fold8');
  });

  it('spells the posture as the server size key', () => {
    expect(devSel(dev('fold8'), true, 'landscape-right')).toBe('fold8-folded-land-right');
    expect(devSel(dev('pixel9'), false, 'landscape-left')).toBe('pixel9-land');
  });
});

describe('padsOf', () => {
  it('pads the shell by bezel across and ends along, swapped when rotated', () => {
    const [across, along] = padsOf(dev('ipse3'));
    expect(across).toBeLessThan(along);
    expect(padsOf(dev('ipse3', { rot: true }))).toEqual([along, across]);
    expect(padsOf(plain)).toEqual([0, 0]);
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
    const touching = camBox(100, 200, false, { w: 10, h: 20, y: 40, x: 0.05, rad: 5, flat: 1 }, 1);
    expect(touching.corners).toBe('0px 0px 5px 0px');
  });

  it('is off when the scaled camera is thinner than half a pixel', () => {
    expect(camBox(100, 200, false, { w: 0.2, h: 10, y: 0 }, 1).on).toBe(false);
  });
});

describe('springs and tweens', () => {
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

it('fits every device camera in the scene markup', () => {
  for (const device of Object.values(DEVICES)) {
    for (const body of Object.values(device.look)) expect(body!.cams.length).toBeLessThanOrEqual(cameraSlots);
  }
});
