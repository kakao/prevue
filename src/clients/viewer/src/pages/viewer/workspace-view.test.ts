import { describe, expect, it } from 'vitest';
import type { ViewerState } from '../../entities/session';
import { workspaceView } from './workspace-view';

const focus = { previewId: 'Card0', fn: 'Card', name: null, systemUi: null, deviceInsets: null, size: null };
const state = (over: object = {}) => ({
  screen: 'focus', focus, tabs: [{ key: 'a', name: 'A.kt', title: 'src/A.kt', active: true }],
  board: { focus: 0, groups: [{ cards: [{ index: 0, title: 'Card · Light' }] }] }, ...over,
}) as unknown as ViewerState;

describe('workspaceView', () => {
  it('names the preview and the file to go back to', () => {
    expect(workspaceView(state())?.header).toEqual({ board: 'A.kt', name: 'Card', fn: null, tip: 'Card · Light' });
  });

  it('shows the function under a named preview', () => {
    expect(workspaceView(state({ focus: { ...focus, name: 'Light' } }))?.header).toMatchObject({ name: 'Light', fn: 'Card' });
  });

  it('falls back to the tab and then the preview for the full name', () => {
    expect(workspaceView(state({ board: null }))?.header.tip).toBe('src/A.kt');
    expect(workspaceView(state({ board: null, tabs: [] }))?.header).toEqual({ board: null, name: 'Card', fn: null, tip: 'Card0' });
  });

  it('is empty outside the focus screen', () => {
    expect(workspaceView(null)).toBeNull();
    expect(workspaceView(state({ screen: 'board' }))).toBeNull();
    expect(workspaceView(state({ focus: null }))).toBeNull();
  });
});
