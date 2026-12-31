import { copyFileSync, globSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { AOSP, NATIVE, OVERLAY, run } from './layout.mts';

export function apply() {
  rmSync(OVERLAY, { recursive: true, force: true });
  const patches = join(NATIVE, 'patches');
  for (const patch of globSync('**/*.patch', { cwd: patches }).sort()) {
    const source = patch.slice(0, -'.patch'.length);
    const target = join(OVERLAY, source);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(join(AOSP, source), target);
    run('patch', ['-s', '-F0', '-p0', target, join(patches, patch)]);
  }
}
