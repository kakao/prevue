import { describe, expect, it } from 'vitest';
import boardContract from '../../../../../../server/app/src/test/contract/viewer.state.board.json';
import type { Board } from '../../../entities/session';
import { holdBoard, NOTHING_HELD } from './held-board';

const example: Board = boardContract.example.board;
const [group] = example.groups, [card] = group.cards;
const turn = (urls: string[], focus = 0, file = '/a.kt'): Board => ({
  ...example, file, focus, groups: [{ ...group, cards: urls.map((imageUrl, index) => ({ ...card, index, imageUrl })) }],
});
const first = turn(['/0?1', '/1?1']);
const onBoard = holdBoard(NOTHING_HELD, first, 'board');

describe('holdBoard', () => {
  it('보드에서는 받은 회차를 그대로 보인다', () => {
    const next = turn(['/0?2', '/1?1']);
    expect(holdBoard(onBoard, next, 'board').shown).toBe(next);
  });

  it('집중 화면에서 온 회차는 숨은 보드를 바꾸지 않는다', () => {
    const inFocus = holdBoard(onBoard, turn(['/0?live', '/1?1']), 'focus');
    expect(inFocus.shown).toBe(first);
  });

  it('조작하던 그림 그대로 돌아오면 이전 보드를 두고 포커스만 옮긴다', () => {
    const live = turn(['/0?1', '/1?live'], 1);
    const back = holdBoard(holdBoard(onBoard, live, 'focus'), live, 'board');
    expect(back.shown).toEqual({ ...first, focus: 1 });
  });

  it('돌아온 뒤 새 그림이 오면 새 회차를 보인다', () => {
    const live = turn(['/0?live', '/1?1']), drawn = turn(['/0?2', '/1?2']);
    const back = holdBoard(holdBoard(onBoard, live, 'focus'), live, 'board');
    expect(holdBoard(back, drawn, 'board').shown).toBe(drawn);
  });

  it('다른 파일로 돌아오면 그 보드를 보인다', () => {
    const live = turn(['/0?live', '/1?1']), other = turn(['/0?live'], 0, '/b.kt');
    expect(holdBoard(holdBoard(onBoard, live, 'focus'), other, 'board').shown).toBe(other);
  });

  it('같은 입력을 다시 넣으면 같은 값을 돌려준다', () => {
    expect(holdBoard(onBoard, first, 'board')).toBe(onBoard);
  });
});
