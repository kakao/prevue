import { describe, expect, it } from 'vitest';
import focusContract from '../../plugin/daemon/daemon/src/test/contract/viewer.state.focus.json';
import tabsContract from '../../plugin/daemon/daemon/src/test/contract/viewer.state.tabs.json';
import { insetScopeChanged, receiveDecision, resizeStatusOf, screenDecision, statusHeld } from './session-decision';
import type { ViewerState } from './state';

const focus = focusContract.example.focus;
const first = tabsContract.example.tabs;
const second = first.map((tab, index) => ({ ...tab, active: index === 1 }));
const board: ViewerState = { ...tabsContract.example, screen: 'board', boot: 'old', busy: false };
const focused: ViewerState = { ...board, screen: 'focus', focus };
const nextCard: ViewerState = { ...focused, board: { ...board.board!, focus: 1 } };
const resized = { ...focus, size: { kind: 'custom' as const, preset: null, widthDp: 400, heightDp: 500 } };

describe('screen transition', () => {
  it('moves along the previous tab order before considering a workspace morph', () => {
    expect(screenDecision(board, { ...focused, tabs: second }).transition).toEqual({ kind: 'tab', direction: 1 });
    const closed = { ...focused, tabs: second };
    const remaining = { ...board, tabs: first.slice(0, 1) };
    expect(screenDecision(closed, remaining).transition).toEqual({ kind: 'tab', direction: -1 });
    expect(screenDecision(remaining, { ...focused, tabs: [...second].reverse() }).transition).toEqual({ kind: 'tab', direction: 1 });
  });

  it('morphs into and out of the workspace on the same tab', () => {
    expect(screenDecision(board, focused).transition.kind).toBe('morph-in');
    expect(screenDecision(focused, board).transition.kind).toBe('morph-out');
  });

  it('crossfades between board cards in the workspace and draws ordinary updates directly', () => {
    expect(screenDecision(focused, nextCard).transition.kind).toBe('crossfade');
    expect(screenDecision(focused, { ...focused, focus: { ...focus, previewId: 'changed' } }).transition.kind).toBe('draw');
    expect(screenDecision(null, focused).transition.kind).toBe('draw');
    expect(screenDecision(board, { ...board, tabs: [] }).transition.kind).toBe('draw');
  });

  it('clears the pick on tab, screen, and workspace card changes', () => {
    const clears = (prev: ViewerState | null, next: ViewerState) => screenDecision(prev, next).clearPick;
    expect(clears(board, { ...board, tabs: second })).toBe(true);
    expect(clears(board, { ...board, screen: 'vacant' })).toBe(true);
    expect(clears(focused, nextCard)).toBe(true);
    expect(clears(board, { ...board, board: nextCard.board })).toBe(false);
    expect(clears(focused, { ...focused, focus: resized })).toBe(false);
    expect(clears(null, focused)).toBe(false);
  });
});

describe('inset overlay scope', () => {
  it('survives resize and new image or stream URLs for the same interactive card', () => {
    expect(insetScopeChanged(focused, { ...focused, focus: { ...resized, imageUrl: '/new.png', streamUrl: '/new-stream' } })).toBe(false);
  });

  it('changes on entry, exit, tab, board card, or preview id changes', () => {
    expect(insetScopeChanged(board, focused)).toBe(true);
    expect(insetScopeChanged(focused, board)).toBe(true);
    expect(insetScopeChanged(focused, { ...focused, tabs: second })).toBe(true);
    expect(insetScopeChanged(focused, nextCard)).toBe(true);
    expect(insetScopeChanged(focused, { ...focused, focus: { ...focus, previewId: 'changed' } })).toBe(true);
    expect(insetScopeChanged(focused, { ...focused, focus: { ...focus, interactive: false } })).toBe(true);
    expect(insetScopeChanged(null, board)).toBe(false);
  });
});

describe('status pill during resize', () => {
  const resize = resizeStatusOf(focus, resized);

  it('captures the previous image and stream when the same interactive preview changes size', () => {
    expect(resize).toEqual({ id: focus.previewId, stream: focus.streamUrl, image: focus.imageUrl });
    expect(resizeStatusOf(resized, { ...resized, size: { ...resized.size } })).toBeNull();
    expect(resizeStatusOf(focus, { ...resized, previewId: 'changed' })).toBeNull();
    expect(resizeStatusOf(focus, { ...resized, interactive: false })).toBeNull();
  });

  it('holds for busy states, unstarted streams, and unchanged URLs', () => {
    expect(statusHeld({ ...focused, busy: true, focus: { ...resized, streamUrl: '/new-stream' } }, resize)).toBe(true);
    expect(statusHeld({ ...focused, focus: { ...resized, streamUrl: '' } }, resize)).toBe(true);
    expect(statusHeld({ ...focused, focus: resized }, resize)).toBe(true);
  });

  it('releases for errors, a different screen or preview, and newly attached content', () => {
    expect(statusHeld({ ...focused, error: 'failed' }, resize)).toBe(false);
    expect(statusHeld(board, resize)).toBe(false);
    expect(statusHeld({ ...focused, focus: { ...resized, previewId: 'changed' } }, resize)).toBe(false);
    expect(statusHeld({ ...focused, focus: { ...resized, streamUrl: '/new-stream' } }, resize)).toBe(false);
    expect(statusHeld({ ...focused, focus: { ...resized, imageUrl: '/new.png' } }, resize)).toBe(false);
    expect(statusHeld(focused, null)).toBe(false);
  });
});

describe('receiving daemon state', () => {
  const incoming = { ...board, boot: 'new', version: 0 };
  const racing = { ...incoming, busy: true };

  it('ignores the old boot and waits for the new daemon and its cards to settle', () => {
    const group = board.board!.groups[0];
    const unrendered = {
      ...incoming,
      board: { ...board.board!, groups: [{ ...group, cards: [{ ...group.cards[0], rendered: false }] }] },
    };
    expect(receiveDecision(board, 'old', true)).toBe('ignore');
    expect(receiveDecision(racing, 'old', true)).toBe('reattach-wait');
    expect(receiveDecision(unrendered, 'old', true)).toBe('reattach-wait');
  });

  it('reloads on the settled new boot regardless of the reset version', () => {
    const settled = { ...incoming, board: { ...board.board!, groups: [] } };
    expect(receiveDecision(settled, 'old', true)).toBe('reattach-reload');
    expect(receiveDecision({ ...settled, board: null }, 'old', true)).toBe('reattach-reload');
    expect(receiveDecision(racing, 'old', false)).toBe('reload');
  });

  it('applies when boot is unknown or unchanged and reloads if a known boot disappears', () => {
    expect(receiveDecision(board, null, false)).toBe('apply');
    expect(receiveDecision(board, undefined, false)).toBe('apply');
    expect(receiveDecision(board, 'old', false)).toBe('apply');
    expect(receiveDecision({ ...board, boot: undefined }, 'old', false)).toBe('reload');
  });
});
