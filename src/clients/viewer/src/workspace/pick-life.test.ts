import { describe, expect, it } from 'vitest';
import focusContract from '../../../../server/app/src/test/contract/viewer.state.focus.json';
import tabsContract from '../../../../server/app/src/test/contract/viewer.state.tabs.json';
import type { ViewerState } from '../state';
import { outlived } from './pick-life';

const focus = focusContract.example.focus;
const otherTab = tabsContract.example.tabs.map((tab, index) => ({ ...tab, active: index === 1 }));
const board: ViewerState = { ...tabsContract.example, screen: 'board', boot: 'old', busy: false };
const focused: ViewerState = { ...board, screen: 'focus', focus };
const nextCard = { ...board.board!, focus: 1 };

describe('pick lifetime', () => {
  it('ends when its own image shows another picture or goes away', () => {
    const pick = { img: 'card-0', picture: '/a.png?t=1', state: board };
    expect(outlived(pick, { img: 'card-0', picture: '/a.png?t=2' })).toBe(true);
    expect(outlived(pick, { img: 'card-0', picture: null })).toBe(true);
    expect(outlived(pick, { img: 'card-0', picture: '/a.png?t=1' })).toBe(false);
    expect(outlived(pick, { img: 'card-1', picture: '/b.png?t=2' })).toBe(false);
    expect(outlived(pick, { img: 'card-1', picture: null })).toBe(false);
  });

  it('ends on tab, screen, and workspace card changes', () => {
    const ends = (from: ViewerState, to: ViewerState) => outlived({ img: 'shot', picture: '/tree?t=1', state: from }, { state: to });
    expect(ends(board, { ...board, tabs: otherTab })).toBe(true);
    expect(ends(board, { ...board, screen: 'vacant' })).toBe(true);
    expect(ends(board, focused)).toBe(true);
    expect(ends(focused, board)).toBe(true);
    expect(ends(focused, { ...focused, board: nextCard })).toBe(true);
    expect(ends(board, { ...board, board: nextCard })).toBe(false);
  });

  it('leaves tree and size changes in the workspace to the picture itself', () => {
    const pick = { img: 'shot', picture: focus.treeUrl, state: focused };
    const size = { kind: 'dp' as const, key: '400x500', widthDp: 400, heightDp: 500 };
    expect(outlived(pick, { state: { ...focused, focus: { ...focus, size, treeUrl: '/tree?t=2' } } })).toBe(false);
  });
});
