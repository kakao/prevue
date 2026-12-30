import { afterEach, expect, it, vi } from 'vitest';
import { flash } from '../runtime/capsule';
import { copyText } from './project-actions';

vi.mock('../runtime/api', () => ({}));
vi.mock('../runtime/capsule', () => ({ flash: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it.each([true, false])('only shows clipboard feedback while the viewer is attached (success = %s)', async success => {
  const writeText = () => success ? Promise.resolve() : Promise.reject(new Error('Denied'));
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const first = new AbortController();
  const pending = copyText('path', 'copied', first.signal);
  first.abort();
  await pending;
  expect(flash).not.toHaveBeenCalled();
  await copyText('path', 'copied', new AbortController().signal);
  expect(flash).toHaveBeenCalledWith(success ? 'copied' : 'path');
});
