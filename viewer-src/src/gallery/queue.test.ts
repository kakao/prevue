import { describe, expect, it } from 'vitest';
import { createCardQueue, viewOf, type CardAnswer } from './queue';

const answer = (sheets = 1): CardAnswer => ({
  sheets, failure: null, front: [{ i: 0, name: 'Preview', variant: null, image: { url: '/a.png', w: 10, h: 20 } }],
});

function harness(limit = 1) {
  const asked: string[] = [];
  const pending = new Map<string, { ok(a: CardAnswer | null): void; fail(): void }>();
  const queue = createCardQueue(path => new Promise((ok, fail) => {
    asked.push(path);
    pending.set(path, { ok, fail: () => fail(new Error('down')) });
  }), limit);
  const settle = async (path: string, a: CardAnswer | null = answer()) => { pending.get(path)!.ok(a); pending.delete(path); await flush(); };
  const reject = async (path: string) => { pending.get(path)!.fail(); pending.delete(path); await flush(); };
  return { queue, asked, settle, reject, inFlight: () => [...pending.keys()] };
}
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

describe('viewOf', () => {
  it('shows the first front sheet when there is one', () => {
    expect(viewOf(answer(3))).toMatchObject({ status: 'done', sheets: 3, image: { url: '/a.png' } });
  });

  it('is an error without a front sheet or without an answer', () => {
    const failure = { t: 'render.failed' };
    expect(viewOf({ sheets: 2, front: [], failure })).toEqual({ status: 'error', sheets: 2, failure });
    expect(viewOf(null)).toEqual({ status: 'error', sheets: 0, failure: null });
  });
});

describe('createCardQueue', () => {
  it('asks one card at a time, lowest order first', async () => {
    const { queue, asked, settle } = harness();
    queue.want('c', 'C', 2);
    queue.want('a', 'A', 0);
    queue.want('b', 'B', 1);
    expect(asked).toEqual(['C']);
    expect(queue.get('a').status).toBe('wait');
    await settle('C');
    expect(asked).toEqual(['C', 'A']);
    await settle('A');
    expect(asked).toEqual(['C', 'A', 'B']);
    expect(queue.get('c').status).toBe('done');
  });

  it('does not ask again for a card that is loading or done', async () => {
    const { queue, asked, settle } = harness();
    queue.want('a', 'A', 0);
    queue.want('a', 'A', 0);
    await settle('A');
    queue.want('a', 'A', 0);
    expect(asked).toEqual(['A']);
  });

  it('puts an urgent card at the front of the line', async () => {
    const { queue, asked, settle } = harness();
    queue.want('a', 'A', 0);
    queue.want('b', 'B', 1);
    queue.want('c', 'C', 2);
    queue.urgent('c', 'C');
    await settle('A');
    expect(asked).toEqual(['A', 'C']);
  });

  it('keeps an urgent card urgent when it is wanted again in grid order', async () => {
    const { queue, asked, settle } = harness();
    queue.want('a', 'A', 0);
    queue.want('b', 'B', 1);
    queue.urgent('c', 'C');
    queue.want('c', 'C', 9);
    await settle('A');
    expect(asked).toEqual(['A', 'C']);
  });

  it('holds the line while paused but still asks for urgent cards', async () => {
    const { queue, asked, settle } = harness();
    queue.pause(true);
    queue.want('a', 'A', 0);
    expect(asked).toEqual([]);
    queue.urgent('b', 'B');
    expect(asked).toEqual(['B']);
    await settle('B');
    expect(asked).toEqual(['B']);
    queue.pause(false);
    expect(asked).toEqual(['B', 'A']);
  });

  it('drops a waiting card back to idle, but not an urgent one', async () => {
    const { queue, asked, settle } = harness();
    queue.want('a', 'A', 0);
    queue.want('b', 'B', 1);
    queue.urgent('c', 'C');
    queue.drop('b');
    queue.drop('c');
    expect(queue.get('b').status).toBe('idle');
    expect(queue.get('c').status).toBe('wait');
    await settle('A');
    expect(asked).toEqual(['A', 'C']);
  });

  it('asks again only once when a done card loses its image', async () => {
    const { queue, asked, settle } = harness();
    queue.want('a', 'A', 0);
    await settle('A');
    queue.lost('a', 'A', 0);
    expect(asked).toEqual(['A', 'A']);
    await settle('A');
    queue.lost('a', 'A', 0);
    expect(asked).toEqual(['A', 'A']);
  });

  it('does not retry a card that is not done', async () => {
    const { queue, asked, settle } = harness();
    queue.want('a', 'A', 0);
    await settle('A', null);
    queue.lost('a', 'A', 0);
    expect(asked).toEqual(['A']);
    expect(queue.get('a').status).toBe('error');
  });

  it('turns a failed request into an error and moves on', async () => {
    const { queue, asked, reject } = harness();
    queue.want('a', 'A', 0);
    queue.want('b', 'B', 1);
    await reject('A');
    expect(queue.get('a')).toEqual({ status: 'error', sheets: 0, failure: null });
    expect(asked).toEqual(['A', 'B']);
  });

  it('runs up to the limit at once', () => {
    const { queue, inFlight } = harness(2);
    for (const [i, k] of ['a', 'b', 'c'].entries()) queue.want(k, k.toUpperCase(), i);
    expect(inFlight()).toEqual(['A', 'B']);
  });

  it('tells subscribers about each change until they unsubscribe', async () => {
    const { queue, settle } = harness();
    let calls = 0;
    const off = queue.subscribe(() => { calls++; });
    queue.want('a', 'A', 0);
    await settle('A');
    expect(calls).toBe(3);
    off();
    queue.want('b', 'B', 1);
    expect(calls).toBe(3);
  });
});
