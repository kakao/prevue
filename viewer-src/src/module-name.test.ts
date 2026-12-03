import { describe, expect, it } from 'vitest';
import { moduleOf } from './module-name';

describe('moduleOf', () => {
  it('drops the leading colon and joins segments with slashes', () => {
    expect(moduleOf(':app')).toBe('app');
    expect(moduleOf(':core:ui')).toBe('core/ui');
  });

  it('drops trailing impl and api segments', () => {
    expect(moduleOf(':feature:f0:impl')).toBe('feature/f0');
    expect(moduleOf(':feature:f0:api')).toBe('feature/f0');
    expect(moduleOf(':feature:f0:api:impl')).toBe('feature/f0');
  });

  it('keeps impl or api in the middle or when it is the only segment', () => {
    expect(moduleOf(':impl:core')).toBe('impl/core');
    expect(moduleOf(':impl')).toBe('impl');
    expect(moduleOf(':api:impl')).toBe('api');
  });

  it('returns an empty name for a missing module', () => {
    expect(moduleOf(null)).toBe('');
    expect(moduleOf(undefined)).toBe('');
    expect(moduleOf('')).toBe('');
    expect(moduleOf(':')).toBe('');
  });
});
