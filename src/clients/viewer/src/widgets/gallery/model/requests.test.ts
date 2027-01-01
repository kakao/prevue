import { describe, expect, it } from 'vitest';
import { viewOf, type CardAnswer, type PreviewFile } from './cards';
import { createCardRequests } from './requests';

const answer = (url = '/a.png', sheets = 1): CardAnswer => ({ sheets, failure: null, front: [{ i: 0, name: 'Preview', variant: null, image: { url, w: 10, h: 20 } }] });
const file = (path: string, mtime = 1, shots: CardAnswer | null = null): PreviewFile => ({ path, rel: `${path}.kt`, module: '', mtime, functions: [], shots });
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

function harness(...paths: string[]) {
  const asked: string[] = [];
  const pending: Array<{ path: string; ok(a: CardAnswer | null): void; fail(): void }> = [];
  const cards = createCardRequests(path => new Promise((ok, fail) => { asked.push(path); pending.push({ path, ok, fail: () => fail(new Error('down')) }); }));
  cards.update(paths.map(p => file(p)));
  const settle = async (a: CardAnswer | null = answer()) => { pending.shift()!.ok(a); await flush(); };
  const reject = async () => { pending.shift()!.fail(); await flush(); };
  const image = (path: string) => { const view = cards.get(path); return view.status === 'done' ? view.image.url : view.status; };
  return { cards, asked, pending, settle, reject, image };
}

describe('viewOf', () => {
  it('앞 장이 있으면 그 그림을 보인다', () => {
    expect(viewOf(answer('/a.png', 3))).toMatchObject({ status: 'done', sheets: 3, image: { url: '/a.png' } });
  });

  it('앞 장이 없으면 이유와 함께 실패다', () => {
    const failure = { t: 'render.failed' };
    expect(viewOf({ sheets: 2, front: [], failure })).toEqual({ status: 'error', sheets: 2, failure });
  });
});

describe('보이는 카드의 요청', () => {
  it('한 번에 하나씩, 보이는 카드를 목록 순서로 묻는다', async () => {
    const { cards, asked, settle, pending } = harness('a', 'b', 'c', 'd');
    for (const path of ['c', 'b', 'a']) cards.show(path);
    expect(asked).toEqual(['c']);
    await settle();
    await settle();
    await settle();
    expect(asked).toEqual(['c', 'a', 'b']);
    expect(pending).toEqual([]);
  });

  it('묻는 중이거나 받은 카드는 다시 보여도 묻지 않는다', async () => {
    const { cards, asked, settle } = harness('a');
    cards.show('a');
    cards.hide('a');
    cards.show('a');
    await settle();
    cards.hide('a');
    cards.show('a');
    expect(asked).toEqual(['a']);
  });

  it('기다리다 화면을 벗어난 카드는 묻지 않는다', async () => {
    const { cards, asked, settle } = harness('a', 'b');
    cards.show('a');
    cards.show('b');
    cards.hide('b');
    await settle();
    expect(asked).toEqual(['a']);
  });

  it('연 카드는 멈춘 동안에도 맨 먼저 묻고, 풀면 나머지를 잇는다', async () => {
    const { cards, asked, settle } = harness('a', 'b', 'c');
    cards.show('a');
    cards.show('b');
    cards.pause(true);
    cards.first('c');
    await settle();
    expect(asked).toEqual(['a', 'c']);
    await settle();
    expect(asked).toEqual(['a', 'c']);
    cards.pause(false);
    expect(asked).toEqual(['a', 'c', 'b']);
  });

  it('이미 받은 카드를 열었으면, 멈춘 동안 그 파일이 바뀌어도 묻지 않는다', async () => {
    const { cards, asked, settle } = harness('a');
    cards.show('a');
    await settle();
    cards.first('a');
    cards.pause(true);
    cards.update([file('a', 2)]);
    expect(asked).toEqual(['a']);
  });

  it('묻는 중에 연 카드도 응답을 받고 나면, 멈춘 동안 그 파일이 바뀌어도 묻지 않는다', async () => {
    const { cards, asked, settle } = harness('a');
    cards.show('a');
    cards.first('a');
    cards.pause(true);
    await settle();
    cards.update([file('a', 2)]);
    expect(asked).toEqual(['a']);
  });

  it('묻는 중에 연 카드의 파일이 바뀌었으면 멈춘 동안에도 새 파일로 묻는다', async () => {
    const { cards, asked, settle, image } = harness('a');
    cards.show('a');
    cards.first('a');
    cards.pause(true);
    cards.update([file('a', 2)]);
    await settle(answer('/old.png'));
    await settle(answer('/new.png'));
    expect([asked, image('a')]).toEqual([['a', 'a'], '/new.png']);
  });

  it('서버가 결과를 함께 준 카드는 성공이든 실패든 묻지 않는다', () => {
    const { cards, asked, image } = harness();
    cards.update([file('a', 1, answer('/kept.png')), file('b', 1, { sheets: 1, front: [], failure: null })]);
    cards.show('a');
    cards.show('b');
    expect([asked, image('a'), image('b')]).toEqual([[], '/kept.png', 'error']);
  });

  it('요청이 실패하면 실패로 두고 다음 카드로 간다', async () => {
    const { cards, asked, reject } = harness('a', 'b');
    cards.show('a');
    cards.show('b');
    await reject();
    expect(cards.get('a')).toEqual({ status: 'error', sheets: 0, failure: null });
    expect(asked).toEqual(['a', 'b']);
  });

  it('바뀌지 않은 카드의 표시 값은 같은 객체다', async () => {
    const { cards, settle } = harness('a');
    cards.show('a');
    await settle();
    const before = cards.get('a');
    cards.update([file('a')]);
    expect(cards.get('a')).toBe(before);
    const kept = file('b', 1, answer());
    cards.update([kept]);
    expect(cards.get('b')).toBe(cards.get('b'));
  });

  it('구독을 풀면 알리지 않는다', async () => {
    const { cards, settle } = harness('a');
    let calls = 0;
    const off = cards.subscribe(() => { calls++; });
    cards.show('a');
    await settle();
    expect(calls).toBe(1);
    off();
    cards.update([]);
    expect(calls).toBe(1);
  });
});

describe('늦게 온 응답', () => {
  it('카드가 화면을 벗어나고 멈춰도 같은 파일이면 결과를 남긴다', async () => {
    const { cards, asked, settle, image } = harness('a');
    cards.show('a');
    cards.hide('a');
    cards.pause(true);
    await settle(answer('/late.png'));
    cards.pause(false);
    cards.show('a');
    expect([asked, image('a')]).toEqual([['a'], '/late.png']);
  });

  it('그 사이 파일이 바뀌었으면 버리고 새 파일로 다시 묻는다', async () => {
    const { cards, asked, settle, image } = harness('a');
    cards.show('a');
    cards.update([file('a', 2)]);
    expect(asked).toEqual(['a']);
    await settle(answer('/old.png'));
    expect([asked, image('a')]).toEqual([['a', 'a'], 'loading']);
    await settle(answer('/new.png'));
    expect(image('a')).toBe('/new.png');
  });

  it('목록에서 빠진 파일의 응답은 버리고 다음 카드로 간다', async () => {
    const { cards, asked, settle, image } = harness('a', 'b');
    cards.show('a');
    cards.show('b');
    cards.update([file('b')]);
    await settle(answer('/gone.png'));
    cards.update([file('a'), file('b')]);
    expect([asked, image('a')]).toEqual([['a', 'b'], 'loading']);
  });

  it('뷰어가 끝난 뒤 온 응답은 새 뷰어에 닿지 않는다', async () => {
    const { cards, asked, pending, settle, image } = harness('a');
    cards.show('a');
    cards.reset();
    cards.update([file('a')]);
    cards.show('a');
    expect(asked).toEqual(['a', 'a']);
    await settle(answer('/before.png'));
    expect([image('a'), pending.length]).toEqual(['loading', 1]);
    await settle(answer('/after.png'));
    expect(image('a')).toBe('/after.png');
  });
});

describe('그림을 받지 못한 카드', () => {
  it('파일마다 한 번만 다시 묻는다', async () => {
    const { cards, asked, settle } = harness('a');
    cards.show('a');
    await settle();
    cards.lost('a', '/a.png');
    expect(asked).toEqual(['a', 'a']);
    await settle();
    cards.lost('a', '/a.png');
    expect(asked).toEqual(['a', 'a']);
    cards.update([file('a', 2)]);
    await settle();
    cards.lost('a', '/a.png');
    expect(asked).toEqual(['a', 'a', 'a', 'a']);
  });

  it('서버가 준 그림이 깨지면 묻고, 새 그림을 주면 그것을 쓴다', async () => {
    const { cards, asked, settle, image } = harness();
    cards.update([file('a', 1, answer('/broken.png'))]);
    cards.show('a');
    cards.lost('a', '/broken.png');
    await settle(answer('/asked.png'));
    expect([asked, image('a')]).toEqual([['a'], '/asked.png']);
    cards.update([file('a', 1, answer('/broken.png'))]);
    expect(image('a')).toBe('/asked.png');
    cards.update([file('a', 1, answer('/fresh.png'))]);
    expect(image('a')).toBe('/fresh.png');
    cards.update([file('a', 2, answer('/newer.png'))]);
    expect([asked, image('a')]).toEqual([['a'], '/newer.png']);
  });

  it('이미 바뀐 그림의 늦은 실패는 새 그림을 건드리지 않는다', () => {
    const { cards, asked, image } = harness();
    cards.update([file('a', 1, answer('/now.png'))]);
    cards.show('a');
    cards.lost('a', '/before.png');
    expect([asked, image('a')]).toEqual([[], '/now.png']);
  });
});
