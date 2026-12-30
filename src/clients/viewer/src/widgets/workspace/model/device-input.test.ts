import { describe, expect, it } from 'vitest';
import { createDeviceInput } from './device-input';

function recorded() {
  const sent: unknown[][] = [];
  let hold: Promise<unknown> = Promise.resolve();
  const input = createDeviceInput({
    touch: async (type, x, y) => { sent.push([type, x, y]); await hold; },
    wheel: async ({ x, y, dx, dy }) => { sent.push(['wheel', x, y, dx, dy]); await hold; },
  });
  const settle = () => new Promise(done => setTimeout(done));
  return { input, sent, settle, block() { let open!: () => void; hold = new Promise<void>(done => { open = done; }); return open; } };
}

describe('createDeviceInput', () => {
  it('sends one press, the latest drag while busy, and one release in order', async () => {
    const { input, sent, settle, block } = recorded(), open = block();
    input.press(10, 10);
    input.drag(20, 20);
    input.drag(40, 40);
    input.release(41, 41);
    open();
    await settle();
    expect(sent).toEqual([['press', 10, 10], ['drag', 40, 40], ['release', 41, 41]]);
  });

  it('ignores small movement and a drag without a press', async () => {
    const { input, sent, settle } = recorded();
    input.drag(90, 90);
    input.press(10, 10);
    input.drag(13, 13);
    input.release(13, 13);
    await settle();
    expect(sent).toEqual([['press', 10, 10], ['release', 13, 13]]);
  });

  it('releases the first touch before pressing again and on losing focus', async () => {
    const { input, sent, settle } = recorded();
    input.press(1, 1);
    input.press(2, 2);
    input.letGo();
    input.letGo();
    await settle();
    expect(sent).toEqual([['press', 1, 1], ['release', 1, 1], ['press', 2, 2], ['release', 2, 2]]);
  });

  it('sends nothing more after the press is dropped', async () => {
    const { input, sent, settle } = recorded();
    input.press(1, 1);
    input.drop();
    expect(input.pressing()).toBe(false);
    input.release(1, 1);
    await settle();
    expect(sent).toEqual([['press', 1, 1]]);
  });

  it('does not merge wheel turns across a touch', async () => {
    const { input, sent, settle, block } = recorded(), open = block();
    input.wheel(5, 5, 0, 1);
    input.wheel(5, 5, 0, 2);
    input.press(5, 5);
    input.wheel(5, 5, 0, 4);
    open();
    await settle();
    expect(sent).toEqual([['wheel', 5, 5, 0, 3], ['press', 5, 5], ['wheel', 5, 5, 0, 4]]);
  });

  it('keeps sending after a request fails', async () => {
    const sent: string[] = [];
    const input = createDeviceInput({ touch: async type => { sent.push(type); if (type === 'press') throw Error('offline'); }, wheel: async () => {} });
    input.press(1, 1);
    input.release(1, 1);
    await new Promise(done => setTimeout(done));
    expect(sent).toEqual(['press', 'release']);
  });
});
