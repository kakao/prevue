import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  capsuleContent,
  dismissToast,
  flash,
  hideOnce,
  renderError,
  resetCapsule,
  setStatus,
  setSummary,
  showOnce,
} from './capsule';

describe('capsule toast stack', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    renderError('');
    setSummary('');
    for (const t of [...capsuleContent().toasts]) dismissToast(t.id);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('clears notifications and their timers when the viewer stops', () => {
    flash('pending');
    setStatus('error', 'error');
    resetCapsule();
    expect(vi.getTimerCount()).toBe(0);
    expect(capsuleContent().toasts).toEqual([]);
  });

  it('stacks multiple flash toasts and dismisses each independently after 2500ms', () => {
    flash('first');
    vi.advanceTimersByTime(1000);
    flash('second');

    expect(capsuleContent().toasts.map(t => [t.kind, t.text])).toEqual([
      ['flash', 'first'],
      ['flash', 'second'],
    ]);

    vi.advanceTimersByTime(1500);
    expect(capsuleContent().toasts.map(t => [t.kind, t.text])).toEqual([
      ['flash', 'second'],
    ]);

    vi.advanceTimersByTime(1000);
    expect(capsuleContent().toasts).toEqual([]);
  });

  it('keeps once, error, summary, and flash as separate toasts', () => {
    showOnce('k1', () => 'First sentence. Second sentence.');
    setStatus('Render failed', 'error');
    setSummary('No source index');
    flash('Copied');

    expect(capsuleContent().toasts.map(t => t.kind)).toEqual(['once', 'error', 'summary', 'flash']);
    hideOnce('k1');
    expect(capsuleContent().toasts.map(t => t.kind)).toEqual(['error', 'summary', 'flash']);
  });

  it('dismisses error toast until a different error arrives', () => {
    renderError('Failed A');
    expect(capsuleContent().toasts.map(t => t.kind)).toEqual(['error']);

    dismissToast('error');
    expect(capsuleContent().toasts).toEqual([]);

    renderError('Failed A');
    expect(capsuleContent().toasts).toEqual([]);

    renderError('Failed B');
    expect(capsuleContent().toasts.map(t => t.text)).toEqual(['Failed B']);
  });
});
