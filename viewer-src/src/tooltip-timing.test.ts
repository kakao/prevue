import { describe, expect, it } from 'vitest';
import { createTipClock, type TipKind } from './tooltip-timing';

const TIP_DELAY = 450;
const TIP_WARM = 300;
const CARD_GRACE = 150;

function setup() {
  let time = 0;
  let timers: { at: number; run: () => void; id: number }[] = [];
  let next = 0;
  const log: string[] = [];
  const clock = createTipClock<string>({ delay: TIP_DELAY, warm: TIP_WARM, grace: CARD_GRACE }, {
    set: (run, ms) => { const id = next++; timers.push({ at: time + ms, run, id }); return id; },
    clear: id => { timers = timers.filter(t => t.id !== id); },
    now: () => time,
  }, {
    open: (target: string, kind: TipKind, instant: boolean) => log.push(`open ${target} ${kind}${instant ? ' instant' : ''}`),
    close: (instant: boolean) => log.push(`close${instant ? ' instant' : ''}`),
  });
  const advance = (ms: number) => {
    const end = time + ms;
    for (;;) {
      const due = timers.filter(t => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      timers = timers.filter(t => t !== due);
      time = due.at;
      due.run();
    }
    time = end;
  };
  return { clock, log, advance };
}

describe('createTipClock', () => {
  it('opens the first tooltip only after the delay', () => {
    const { clock, log, advance } = setup();
    clock.hover('a', 'tip');
    advance(TIP_DELAY - 1);
    expect(log).toEqual([]);
    advance(1);
    expect(log).toEqual(['open a tip']);
  });

  it('does not open when the pointer leaves before the delay', () => {
    const { clock, log, advance } = setup();
    clock.hover('a', 'tip');
    advance(TIP_DELAY / 2);
    clock.unhover('a');
    advance(TIP_DELAY);
    expect(log).toEqual([]);
  });

  it('opens the next tooltip instantly within the warm window', () => {
    const { clock, log, advance } = setup();
    clock.hover('a', 'tip');
    advance(TIP_DELAY);
    clock.unhover('a');
    advance(TIP_WARM - 1);
    clock.hover('b', 'tip');
    expect(log).toEqual(['open a tip', 'close', 'open b tip instant']);
  });

  it('waits again once the warm window has passed', () => {
    const { clock, log, advance } = setup();
    clock.hover('a', 'tip');
    advance(TIP_DELAY);
    clock.unhover('a');
    advance(TIP_WARM);
    clock.hover('b', 'tip');
    expect(log).toEqual(['open a tip', 'close']);
    advance(TIP_DELAY);
    expect(log.at(-1)).toBe('open b tip');
  });

  it('switches instantly while one is open', () => {
    const { clock, log, advance } = setup();
    clock.hover('a', 'tip');
    advance(TIP_DELAY);
    clock.hover('b', 'tip');
    expect(log).toEqual(['open a tip', 'open b tip instant']);
    expect(clock.open).toBe('b');
  });

  it('dismiss closes instantly and resets the warm window', () => {
    const { clock, log, advance } = setup();
    clock.hover('a', 'tip');
    advance(TIP_DELAY);
    clock.dismiss();
    clock.hover('b', 'tip');
    expect(log).toEqual(['open a tip', 'close instant']);
    advance(TIP_DELAY);
    expect(log.at(-1)).toBe('open b tip');
  });

  it('dismiss cancels a pending tooltip', () => {
    const { clock, log, advance } = setup();
    clock.hover('a', 'tip');
    clock.dismiss();
    advance(TIP_DELAY);
    expect(log).toEqual([]);
  });

  it('opens a card at once and keeps it through the grace', () => {
    const { clock, log, advance } = setup();
    clock.hover('s', 'card');
    clock.unhover('s');
    advance(CARD_GRACE - 1);
    clock.hover('s', 'card');
    advance(CARD_GRACE);
    expect(log).toEqual(['open s card']);
  });

  it('closes a card after the grace', () => {
    const { clock, log, advance } = setup();
    clock.hover('s', 'card');
    clock.unhover('s');
    advance(CARD_GRACE);
    expect(log).toEqual(['open s card', 'close']);
  });

  it('a tooltip replaces an open card', () => {
    const { clock, log } = setup();
    clock.hover('s', 'card');
    clock.unhover('s');
    clock.hover('a', 'tip');
    expect(log).toEqual(['open s card', 'open a tip instant']);
  });

  it('a card replaces an open tooltip', () => {
    const { clock, log, advance } = setup();
    clock.hover('a', 'tip');
    advance(TIP_DELAY);
    clock.hover('s', 'card');
    expect(log).toEqual(['open a tip', 'open s card']);
  });
});
