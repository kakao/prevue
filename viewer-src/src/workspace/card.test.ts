import { describe, expect, it } from 'vitest';
import { indexOf, originOf } from './card';

const index = indexOf({
  composables: [
    { name: 'PearlScreen', module: ':app' },
    { name: 'Label', module: ':lib' },
  ],
});

describe('originOf', () => {
  it('returns compose or library directly when reported by the daemon', () => {
    expect(originOf({ name: 'Text', origin: 'compose' }, null)).toBe('compose');
    expect(originOf({ name: 'Title', origin: 'library' }, index)).toBe('library');
  });

  it('resolves the defining module from the index for project composables', () => {
    expect(originOf({ name: 'Label', origin: 'project' }, index)).toEqual({ module: ':lib' });
  });

  it('returns null when a project composable has no matching module, name, or index', () => {
    expect(originOf({ name: 'Unknown', origin: 'project' }, index)).toBeNull();
    expect(originOf({ name: '', origin: 'project' }, index)).toBeNull();
    expect(originOf({ name: 'Label', origin: 'project' }, null)).toBeNull();
  });

  it('returns null without guessing from the index when the daemon origin is unknown', () => {
    expect(originOf({ name: 'PearlScreen', origin: null }, index)).toBeNull();
    expect(originOf({ name: 'PearlScreen', origin: undefined }, index)).toBeNull();
  });
});
