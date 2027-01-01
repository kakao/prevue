import type { common } from './common.js';
import type { Input } from './input.js';

export type { HttpResponse } from './input.js';
export type TouchInput = Input<{
  x: typeof common.x & { required: true };
  y: typeof common.y & { required: true };
  action: typeof common.action & { required: false };
}>;
