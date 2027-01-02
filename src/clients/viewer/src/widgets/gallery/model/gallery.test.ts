import { describe, expect, it } from 'vitest';
import type { CardAnswer, PreviewFile } from './cards';
import { coversBoard, createGallery } from './gallery';

const file = (path: string, more: Partial<PreviewFile> = {}): PreviewFile => ({ path, rel: `${path}.kt`, module: '', mtime: 1, functions: [], ...more });
const drawn: CardAnswer = { sheets: 1, failure: null, front: [{ i: 0, name: 'P', variant: null, image: { url: '/a.png', w: 1, h: 1 } }] };
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

function harness(files: PreviewFile[] = [file('a'), file('b')]) {
  const server = { files, ready: true, down: false };
  const lists: Array<() => void> = [], asked: string[] = [];
  const gallery = createGallery({
    loadFiles: () => new Promise(resolve => {
      const { ready, files } = server;
      lists.push(() => resolve(server.down ? { status: 'loadFailed', files: null }
        : ready ? { status: 'ready', files } : { status: 'loading', files: null }));
    }),
    askCard: async path => { asked.push(path); if (server.down) throw new Error('down'); return drawn; },
  });
  const listed = async () => { lists.shift()!(); await flush(); };
  return { gallery, server, lists, asked, listed };
}

describe('목록', () => {
  it('늦게 온 앞 목록이 새 목록을 덮지 않는다', async () => {
    const { gallery, server, lists } = harness();
    gallery.load();
    server.files = [file('c')];
    gallery.load();
    lists[1]();
    await flush();
    lists[0]();
    await flush();
    expect(gallery.getState().sections?.flatMap(s => s.cards.map(c => c.file.path))).toEqual(['c']);
  });

  it('뷰어가 끝난 뒤 온 목록은 버린다', async () => {
    const { gallery, listed } = harness();
    gallery.load();
    gallery.reset();
    await listed();
    expect(gallery.getState().sections).toBeNull();
  });

  it('보이지 않을 때는 그림 알림으로 목록을 받지 않는다', () => {
    const { gallery, lists } = harness();
    gallery.filesChanged();
    expect(lists).toHaveLength(0);
    gallery.enter();
    gallery.filesChanged();
    expect(lists).toHaveLength(2);
  });
});

describe('다시 들어올 때', () => {
  const visit = async (h: ReturnType<typeof harness>) => { h.gallery.enter(); await h.listed(); await flush(); };

  it('실패한 카드만 한 번 더 묻고, 머무는 동안에는 되풀이하지 않는다', async () => {
    const h = harness();
    await visit(h);
    h.gallery.cards.show('a');
    await flush();
    h.server.down = true;
    h.gallery.cards.show('b');
    await flush();
    expect(h.gallery.cards.get('b').status).toBe('error');
    h.server.down = false;
    h.gallery.filesChanged();
    await h.listed();
    expect(h.asked).toEqual(['a', 'b']);
    h.gallery.leave();
    await visit(h);
    expect(h.asked).toEqual(['a', 'b', 'b']);
    expect(h.gallery.cards.get('b').status).toBe('done');
  });

  it('목록을 받지 못하면 받아 둔 카드와 다시 물을 차례를 남긴다', async () => {
    const h = harness();
    await visit(h);
    h.gallery.cards.show('a');
    await flush();
    h.server.down = true;
    h.gallery.cards.show('b');
    await flush();
    h.gallery.leave();
    await visit(h);
    expect(h.gallery.getState()).toMatchObject({ status: 'loadFailed', sections: null });
    h.server.down = false;
    h.gallery.filesChanged();
    await h.listed();
    expect(h.asked).toEqual(['a', 'b', 'b']);
    expect(['a', 'b'].map(path => h.gallery.cards.get(path).status)).toEqual(['done', 'done']);
  });

  it('서버가 실패로 기억한 카드는 묻지 않는다', async () => {
    const h = harness([file('a', { shots: { sheets: 1, front: [], failure: null } })]);
    h.gallery.cards.show('a');
    await visit(h);
    h.gallery.leave();
    await visit(h);
    expect([h.asked, h.gallery.cards.get('a').status]).toEqual([[], 'error']);
  });

  it('색인 중에 들어왔으면 색인이 끝난 목록에서 다시 묻는다', async () => {
    const h = harness();
    h.gallery.cards.show('a');
    await visit(h);
    h.gallery.leave();
    h.server.ready = false;
    h.gallery.enter();
    await h.listed();
    h.server.ready = true;
    h.gallery.filesChanged();
    await h.listed();
    expect(h.gallery.getState().status).toBe('ready');
    expect(h.gallery.cards.get('a').status).toBe('done');
  });
});

describe('열림과 시트', () => {
  it('덮은 탭이 바뀌거나 한 장으로 들어가면 닫힌다', () => {
    const { gallery } = harness();
    gallery.open('a', 120);
    gallery.follow('a', 'board');
    expect(gallery.getState()).toMatchObject({ open: true, over: { tab: 'a', scroll: 120 } });
    gallery.follow('b', 'board');
    expect(gallery.getState().open).toBe(false);
    gallery.open('a', 0);
    gallery.follow('a', 'focus');
    expect(gallery.getState().open).toBe(false);
  });

  it('탭이 없으면 시작 화면이고, 덮은 탭 위에서만 보인다', () => {
    const open = { open: true, over: { tab: 'a', scroll: 0 } };
    expect(coversBoard({ open: false, over: null }, 'empty', null)).toBe(true);
    expect(coversBoard(open, 'board', 'a')).toBe(true);
    expect(coversBoard(open, 'board', 'b')).toBe(false);
    expect(coversBoard(open, 'focus', 'a')).toBe(false);
  });

  it('시트가 열린 동안 카드 줄이 멈추고, 연 파일이 빠지면 시트를 닫고 잇는다', async () => {
    const h = harness();
    h.gallery.enter();
    await h.listed();
    h.gallery.openSheet('a', false);
    h.gallery.cards.show('b');
    await flush();
    expect(h.asked).toEqual(['a']);
    h.server.files = [file('b')];
    h.gallery.filesChanged();
    await h.listed();
    expect(h.gallery.getState().sheet).toBeNull();
    expect(h.asked).toEqual(['a', 'b']);
  });

  it('갤러리를 떠나면 시트가 닫히고, 보이지 않는 시트는 닫기를 먹지 않는다', () => {
    const { gallery } = harness();
    gallery.enter();
    gallery.openSheet('a', true);
    expect(gallery.closeSheet()).toBe(true);
    expect(gallery.getState().sheet?.closing).toBe(true);
    gallery.leave();
    expect([gallery.getState().sheet, gallery.closeSheet()]).toEqual([null, false]);
  });
});
