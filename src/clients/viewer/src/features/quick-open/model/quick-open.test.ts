import { createPreviewFiles } from '../../../entities/preview-files';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQuickOpen, type OpenSteps } from './quick-open';

const file = { path: '/a.kt', rel: 'a.kt', module: ':app', mtime: 0, functions: [] };
const choice = { path: '/a.kt', fn: null };

function setup() {
  const steps: OpenSteps[] = [], replies: Array<(files: typeof file[]) => void> = [];
  let stored: string[] = [];
  const source = createPreviewFiles<typeof file>(() => new Promise(resolve => { replies.push(files => resolve({ status: 'ready', files })); }));
  const quickOpen = createQuickOpen({
    source,
    openPreview: (_, given) => { steps.push(given); },
    recent: { read: () => stored, write: paths => { stored = paths; } },
  });
  return { quickOpen, source, steps, replies, stored: () => stored };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('createQuickOpen', () => {
  it('returns focus only when cancelled and the opener is still there', () => {
    const { quickOpen } = setup();
    const opener = { isConnected: true, focus: vi.fn() };
    quickOpen.open(opener); quickOpen.close();
    expect(opener.focus).not.toHaveBeenCalled();
    quickOpen.open(opener); quickOpen.close(true);
    expect(opener.focus).toHaveBeenCalledOnce();
    quickOpen.open({ ...opener, isConnected: false }); quickOpen.close(true);
    expect(opener.focus).toHaveBeenCalledOnce();
  });

  it('fetches again on reopen before the previous request completes', async () => {
    const { quickOpen, replies, source } = setup();
    quickOpen.open();
    quickOpen.close();
    quickOpen.open();
    expect(replies).toHaveLength(2);
    replies[1]([file]);
    replies[0]([]);
    await vi.runAllTimersAsync();
    expect(source.getState().files).toEqual([file]);
  });

  it('keeps the newest list when answers arrive out of order', async () => {
    const { quickOpen, source, replies } = setup();
    quickOpen.open();
    source.invalidate();
    void source.load();
    replies[1]([file]);
    await vi.runAllTimersAsync();
    replies[0]([]);
    await vi.runAllTimersAsync();
    expect(source.getState().files).toEqual([file]);
  });

  it('ignores choices until the first one fails or the palette closes', () => {
    const { quickOpen, steps } = setup();
    quickOpen.open();
    quickOpen.pick(choice); quickOpen.pick(choice);
    expect(steps).toHaveLength(1);
    steps[0].failed();
    quickOpen.pick(choice);
    expect(steps).toHaveLength(2);
    quickOpen.close(); quickOpen.open();
    quickOpen.pick(choice);
    expect(steps).toHaveLength(3);
  });

  it('does not let a late failure release a newer choice', () => {
    const { quickOpen, steps } = setup();
    quickOpen.open();
    quickOpen.pick(choice); quickOpen.close(); quickOpen.open();
    quickOpen.pick(choice);
    steps[1].leaving();
    steps[0].failed();
    quickOpen.pick(choice);
    expect(steps).toHaveLength(2);
    vi.advanceTimersByTime(1500);
    expect(quickOpen.getState().open).toBe(false);
  });

  it('closes on the next shown screen, but waits past a blank one', () => {
    const { quickOpen, steps } = setup();
    quickOpen.open();
    quickOpen.shown('/b.kt', false);
    expect(quickOpen.getState().open).toBe(true);
    quickOpen.pick(choice);
    steps[0].leaving();
    quickOpen.shown(null, true);
    expect(quickOpen.getState().open).toBe(true);
    quickOpen.shown('/a.kt', false);
    expect(quickOpen.getState().open).toBe(false);
  });

  it('remembers each opened file once, newest first', () => {
    const { quickOpen, stored } = setup();
    for (const path of ['/a.kt', '/b.kt', '/b.kt', '/a.kt']) quickOpen.shown(path, false);
    expect(stored()).toEqual(['/a.kt', '/b.kt']);
  });

  it('forgets everything on reset, including answers on the way', async () => {
    const { quickOpen, source, replies } = setup();
    quickOpen.open();
    quickOpen.reset();
    source.reset();
    replies[0]([file]);
    await vi.runAllTimersAsync();
    expect(quickOpen.getState().open).toBe(false);
    expect(source.getState().files).toBeNull();
  });
});
