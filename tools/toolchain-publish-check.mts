import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { gradleEnv } from './lint/gradle_jdk.mts';

function snapshot(root: string) {
  const files = new Map<string, { ino: bigint; mode: bigint; mtimeNs: bigint }>();
  for (const file of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (file.isDirectory()) continue;
    const path = join(file.parentPath, file.name);
    files.set(path, statSync(path, { bigint: true }));
  }
  return files;
}

function check(home: string) {
  const root = join(home, '.prevue/toolchain');
  const env = {
    ...gradleEnv(),
    GRADLE_USER_HOME: process.env.GRADLE_USER_HOME || join(homedir(), '.gradle'),
    HOME: home,
  };
  const bake = (...args: string[]) =>
    execFileSync(
      './gradlew',
      ['-q', '--no-daemon', ...(process.env.CI ? [] : ['--offline']), ...args, ':app:syncToolchain'],
      { cwd: join(import.meta.dirname, '../src/server'), env, stdio: 'inherit' },
    );
  bake();
  const before = snapshot(root);
  const find = (prefix: string) => {
    const file = [...before.keys()].sort().find((file) => file.startsWith(join(root, prefix)) && file.endsWith('.jar'));
    if (!file) throw Error('Missing jar under ' + prefix);
    return file;
  };
  const changed = find('lib-');
  const digest = () => createHash('sha256').update(readFileSync(changed)).digest('hex');
  const original = digest();
  const handle = openSync(changed, 'r+');
  try {
    writeSync(handle, 'overwritten in place', 100);
  } finally {
    closeSync(handle);
  }
  writeFileSync(join(dirname(find('compiler-')), 'stray.jar'), 'x');
  bake('--rerun-tasks');
  const after = snapshot(root);
  for (const [file, prev] of before) {
    const next = after.get(file);
    if (!next || prev.mode !== next.mode) throw Error('Missing file or changed permissions: ' + file);
    if (file === changed) {
      if (prev.ino === next.ino || digest() !== original) throw Error('Damaged file was not replaced: ' + file);
    } else if (prev.ino !== next.ino || prev.mtimeNs !== next.mtimeNs)
      throw Error('Unchanged file was rewritten: ' + file);
  }
  if (before.size !== after.size) throw Error('Unexpected toolchain files remain');
  console.log('통과  공유 툴체인 다시 굽기 — 같은 내용 ' + (before.size - 1) + '개는 제자리, 다른 내용 1개만 새 inode');
}

const home = mkdtempSync(join(tmpdir(), 'prevue-toolchain-'));
try {
  check(home);
} finally {
  rmSync(home, { recursive: true, force: true });
}
