import { createSession } from './session';
import { describe, expect, it } from 'vitest';
import focusContract from '../../../../../../server/app/src/test/contract/viewer.state.focus.json';
import tabsContract from '../../../../../../server/app/src/test/contract/viewer.state.tabs.json';
import { insetScopeChanged, receiveDecision, resizeStatusOf, sameTarget, statusHeld, transitionOf } from './decision';
import type { ViewerState } from './state';

const focus = focusContract.example.focus;
const first = tabsContract.example.tabs;
const second = first.map((tab, index) => ({ ...tab, active: index === 1 }));
const board: ViewerState = { ...tabsContract.example, screen: 'board', boot: 'old', busy: false };
const focused: ViewerState = { ...board, screen: 'focus', focus };
const nextCard: ViewerState = { ...focused, board: { ...board.board!, focus: 1 } };
const resized = { ...focus, size: { kind: 'dp' as const, key: '400x500', widthDp: 400, heightDp: 500 } };

describe('screen transition', () => {
  it('moves along the previous tab order before considering a workspace morph', () => {
    expect(transitionOf(board, { ...focused, tabs: second })).toEqual({ kind: 'tab', direction: 1 });
    const closed = { ...focused, tabs: second };
    const remaining = { ...board, tabs: first.slice(0, 1) };
    expect(transitionOf(closed, remaining)).toEqual({ kind: 'tab', direction: -1 });
    expect(transitionOf(remaining, { ...focused, tabs: [...second].reverse() })).toEqual({ kind: 'tab', direction: 1 });
  });

  it('only morphs the requested card even when the latest state is also a workspace', () => {
    expect(sameTarget(focused, { ...focused, version: 42 })).toBe(true);
    expect(sameTarget(focused, nextCard)).toBe(false);
    expect(sameTarget(focused, { ...focused, focus: { ...focus, previewId: 'different' } })).toBe(false);
    expect(sameTarget(board, { ...board, tabs: second })).toBe(false);
    expect(sameTarget(board, { ...board, board: { ...board.board!, file: 'different' } })).toBe(false);
    expect(sameTarget(focused, null)).toBe(false);
  });

  it('morphs into and out of the workspace on the same tab', () => {
    expect(transitionOf(board, focused).kind).toBe('morph-in');
    expect(transitionOf(focused, board).kind).toBe('morph-out');
  });

  it('crossfades between board cards in the workspace and draws ordinary updates directly', () => {
    expect(transitionOf(focused, nextCard).kind).toBe('crossfade');
    expect(transitionOf(focused, { ...focused, focus: { ...focus, previewId: 'changed' } }).kind).toBe('draw');
    expect(transitionOf(null, focused).kind).toBe('draw');
    expect(transitionOf(board, { ...board, tabs: [] }).kind).toBe('draw');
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

describe('receiving server state', () => {
  const incoming = { ...board, boot: 'new', version: 0 };
  const racing = { ...incoming, busy: true };

  it('ignores the old boot and waits for the new server and its cards to settle', () => {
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

describe('server and display snapshots', () => {
  it('accepts only increasing versions, coalesces held states and releases once', () => {
    const session = createSession();
    const draws: number[] = [];
    session.display.subscribe(view => draws.push(view.state!.version));
    session.receive({ ...board, version: 1 }, false);
    session.show();
    expect(session.receive({ ...board, version: 2 }, true)).toBe('hold');
    const last = { ...board, version: 4 };
    expect(session.receive(last, true)).toBe('hold');
    for (const version of [3, 4]) expect(session.receive({ ...board, version }, true)).toBe('ignore');
    expect(session.server.getState().latest).toBe(last);
    expect(session.display.getState().state?.version).toBe(1);
    session.show();
    session.show();
    expect(session.display.getState().state).toBe(last);
    expect(draws).toEqual([1, 4]);
  });

  it('keeps the old board on restart and ignores stale responses on both boots', () => {
    const session = createSession();
    session.receive(board, false);
    session.show();
    session.disconnect('restarting');
    const fresh = { ...board, boot: 'fresh', busy: true, version: 2 };
    expect(session.receive(fresh, false)).toBe('reattach-wait');
    expect(session.receive({ ...board, version: 99 }, false)).toBe('ignore');
    const group = board.board!.groups[0];
    const failed = { ...group.cards[0], rendered: true, ok: false };
    const done = { ...fresh, busy: false, board: { ...board.board!, groups: [{ ...group, cards: [failed] }] } };
    expect(session.receive({ ...done, version: 1 }, false)).toBe('ignore');
    expect(session.receive({ ...done, version: 3 }, false)).toBe('reattach-reload');
    session.show();
    expect(session.display.getState().state).toBe(board);
    session.disconnect('lost');
    expect(session.server.getState().latest).toBeNull();
    expect(session.receive(fresh, false)).toBe('ignore');
    session.reset();
    expect(session.receive(fresh, false)).toBe('apply');
  });

  it('only resumes failed preparation on a newer retry and retains version ordering', () => {
    const session = createSession();
    session.receive({ ...board, version: 10 }, false);
    session.show();
    session.receive({ ...board, version: 12 }, true);
    session.disconnect('lost');
    expect(session.receive({ ...board, version: 11 }, false)).toBe('ignore');
    expect(session.receive({ ...board, version: 11 }, false, true)).toBe('ignore');
    expect(session.connection()).toBe('lost');
    expect(session.receive({ ...board, version: 13 }, false, true)).toBe('apply');
    session.show();
    expect(session.connection()).toBeNull();
    expect(session.display.getState().state?.version).toBe(13);
  });

  it.each([{ tabs: second }, { board: nextCard.board }])('drops the old resize hold across targets with the same preview ID', change => {
    const session = createSession();
    for (const state of [focused, { ...focused, focus: resized, busy: true }, { ...focused, ...change, focus: resized, busy: true }]) {
      session.receive({ ...state, version: session.display.getState().draw + 1 }, false);
      session.show();
    }
    const { resize, state, statusState } = session.display.getState();
    expect(resize).toBeNull();
    expect(statusState).toBe(state);
  });

  it('accepts recovery at a different size even when the stream and image URLs are reused', () => {
    const session = createSession();
    const recovered = { ...focused, focus: resized, version: 2 };
    session.receive({ ...focused, error: 'failed', version: 1 }, false);
    session.show();
    session.receive(recovered, false);
    session.show();
    expect(session.display.getState()).toMatchObject({ statusState: recovered, resize: null });
  });

  it.each(['image', 'cancel', 'error'])('holds just the resize status until %s', reason => {
    const session = createSession();
    const first = { ...focused, version: 1 };
    session.receive(first, false);
    session.show();
    const sizing = { ...focused, version: 2, focus: resized, busy: true };
    session.receive(sizing, false);
    session.show();
    expect(session.display.getState().state).toBe(sizing);
    expect(session.display.getState().statusState).toBe(first);
    const last = { ...sizing, busy: false, version: 3, error: reason === 'error' ? 'failed' : null,
      focus: { ...resized, interactive: reason !== 'cancel', imageUrl: reason === 'image' ? '/changed' : resized.imageUrl } };
    session.receive(last, false);
    session.show();
    expect(session.display.getState().statusState).toBe(last);
    expect(session.display.getState().resize).toBeNull();
  });
});
