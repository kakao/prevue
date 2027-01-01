import { describe, expect, it } from 'vitest';
import boardContract from '../../../../../../server/app/src/test/contract/viewer.state.board.json';
import type { Board, Card } from '../../../entities/session';
import { cardView } from './card-view';

const board: Board = boardContract.example.board;
const base: Card = board.groups[0].cards[0];
const drawn = { ...base, ok: true, rendered: true, imageUrl: '/shot.png?v=1', failure: null };
const failed = { ...base, ok: false, rendered: true, imageUrl: null, failure: 'NoSuchElementException' };
const waiting = { ...base, ok: null, rendered: false, imageUrl: null, failure: null };

describe('cardView', () => {
  it('성공 · 실패 · 대기가 섞인 보드에서 카드마다 자기 상태를 낸다', () => {
    expect([drawn, failed, waiting].map(cardView)).toEqual([
      { kind: 'image', url: '/shot.png?v=1' },
      { kind: 'failed', reason: 'NoSuchElementException' },
      { kind: 'waiting' },
    ]);
  });

  it('결과가 왔는데 그림이 없으면 이유가 비어도 대기가 아니다', () => {
    expect(cardView({ ...failed, failure: null })).toEqual({ kind: 'failed', reason: null });
    expect(cardView({ ...drawn, imageUrl: null })).toEqual({ kind: 'failed', reason: null });
  });

  it('이전 회차의 그림과 실패는 새 결과가 올 때까지 그대로다', () => {
    expect(cardView({ ...drawn, stale: true } as Card)).toEqual(cardView(drawn));
    expect(cardView({ ...failed, stale: true } as Card)).toEqual(cardView(failed));
  });

  it('다음 회차의 결과가 실패를 그림으로, 그림을 실패로 바꾼다', () => {
    expect(cardView({ ...failed, ...drawn, imageUrl: '/shot.png?v=2' })).toEqual({ kind: 'image', url: '/shot.png?v=2' });
    expect(cardView({ ...drawn, ...failed })).toEqual({ kind: 'failed', reason: 'NoSuchElementException' });
  });
});
