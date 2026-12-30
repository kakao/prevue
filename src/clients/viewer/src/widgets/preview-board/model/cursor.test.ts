import { describe, expect, it } from 'vitest';
import boardContract from '../../../../../../server/app/src/test/contract/viewer.state.board.json';
import type { Board } from '../../../entities/session';
import { cursorOn, stepFrom } from './cursor';

const example: Board = boardContract.example.board;
const [group] = example.groups, [card] = group.cards;
const boardOf = (groups: number[][], focus = 0): Board => ({
  ...example, focus, groups: groups.map(indexes => ({ ...group, cards: indexes.map(index => ({ ...card, index })) })),
});
const board = boardOf([[0, 1], [2]]);

describe('cursorOn', () => {
  it('포커스가 그대로면 고른 카드를 지킨다', () => {
    const cursor = { index: 2, focus: 0 };
    expect(cursorOn(board, cursor)).toBe(cursor);
  });

  it('서버 포커스가 바뀌거나 고른 카드가 없어지면 포커스로 간다', () => {
    expect(cursorOn({ ...board, focus: 1 }, { index: 2, focus: 0 })).toEqual({ index: 1, focus: 1 });
    expect(cursorOn(boardOf([[0, 1]]), { index: 2, focus: 0 })).toEqual({ index: 0, focus: 0 });
    expect(cursorOn(board, { index: null, focus: null })).toEqual({ index: 0, focus: 0 });
  });
});

describe('stepFrom', () => {
  it('묶음을 건너 옮기고 양 끝에서 멈춘다', () => {
    expect(stepFrom(board, 1, 1)).toBe(2);
    expect(stepFrom(board, 2, 1)).toBe(2);
    expect(stepFrom(board, 0, -1)).toBe(0);
  });

  it('고른 카드가 없으면 첫 카드로, 빈 보드면 아무 데도 가지 않는다', () => {
    expect(stepFrom(board, null, 1)).toBe(0);
    expect(stepFrom(boardOf([]), null, 1)).toBeNull();
  });
});
