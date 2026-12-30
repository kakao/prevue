import { describe, expect, it } from 'vitest';
import boardContract from '../../../../../../server/app/src/test/contract/viewer.state.board.json';
import type { Board, Card } from '../../../entities/session';
import { layoutBoard, sizesOf, type SeenSizes } from './layout';

const example: Board = boardContract.example.board;
const [group] = example.groups, [card] = group.cards;
const cardsOf = (...cards: Partial<Card>[]) => ({ ...group, cards: cards.map((patch, index) => ({ ...card, index, previewId: 'p' + index, dpGuess: false, failure: null, ...patch })) });
const phone = { widthDp: 360, heightDp: 780 }, unknown = { widthDp: null, heightDp: null };
const room = { width: 1400, rowGap: 40, cardGap: 24 };

describe('sizesOf', () => {
  it('실패한 장은 같은 묶음의 가장 넓은 장을, 기다리는 장은 기본 자리를 쓴다', () => {
    const mixed = cardsOf({ widthDp: 200, heightDp: 100 }, phone, { ...unknown, failure: 'boom' }, unknown);
    expect(sizesOf('/a.kt', mixed, new Map())).toEqual([[200, 100], [360, 780], [360, 780], [360, 640]]);
  });

  it('마지막으로 본 크기를 파일마다 기억한다', () => {
    const seen: SeenSizes = new Map();
    sizesOf('/a.kt', cardsOf({ widthDp: 200, heightDp: 100 }), seen);
    expect(sizesOf('/a.kt', cardsOf({ ...unknown, failure: 'boom' }), seen)).toEqual([[200, 100]]);
    expect(sizesOf('/b.kt', cardsOf(unknown), seen)).toEqual([[360, 640]]);
  });
});

describe('layoutBoard', () => {
  it('묶음의 카드가 한 배율을 쓰고 긴 장만 자른다', () => {
    const [placed] = layoutBoard({ ...example, groups: [cardsOf(phone, { widthDp: 360, heightDp: 2400 })] }, room, new Map());
    expect(placed.cards.map(c => c.width)).toEqual([360 * placed.scale, 360 * placed.scale]);
    expect(placed.cards.map(c => c.clipped)).toEqual([false, true]);
    expect(placed.cards[1].blankHeight).toBe(480);
  });

  it('좁은 카드는 칸만 넓히고 그림은 배율대로 둔다', () => {
    const [placed] = layoutBoard({ ...example, groups: [cardsOf({ widthDp: 64, heightDp: 28, dpGuess: true })] }, room, new Map());
    expect(placed).toMatchObject({ scale: 1, guessed: true, wraps: false });
    expect(placed.cards[0]).toMatchObject({ width: 64, column: 100, blankHeight: 120 });
  });
});
