import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { jdk } from './java.ts';

vi.mock('node:fs', async importOriginal => {
  const fs = await importOriginal<typeof import('node:fs')>();
  return {
    ...fs,
    accessSync(path: string, mode: number) {
      if (path.startsWith('/Applications/')) throw new Error('missing');
      fs.accessSync(path, mode);
    },
    globSync(pattern: string) {
      return pattern.startsWith('/Library/') ? [] : fs.globSync(pattern);
    },
  };
});

it('discovers local JDK installations and gives a supported Android Studio runtime priority', () => {
  const home = mkdtempSync(join(tmpdir(), 'prevue-java-'));
  const studio = join(home, 'Applications/Android Studio.app/Contents/jbr/Contents/Home');
  const brew = join(home, 'brew');
  const manager = join(home, 'sdkman');
  const install = (path: string, version: number) => {
    mkdirSync(join(path, 'bin'), { recursive: true });
    writeFileSync(join(path, 'bin/java'), '', { mode: 0o755 });
    writeFileSync(join(path, 'release'), 'JAVA_VERSION="' + version + '.0.5"');
    return path;
  };
  try {
    vi.stubEnv('HOME', home);
    vi.stubEnv('HOMEBREW_PREFIX', brew);
    vi.stubEnv('SDKMAN_DIR', manager);
    for (const key of ['PREVUE_JDK', 'PREVUE_JDK_SEARCH', 'JAVA_HOME']) vi.stubEnv(key, '');
    expect(jdk()[1]).toBe('none');
    const sdkman = install(join(manager, 'candidates/java/21'), 21);
    expect(jdk()).toEqual([sdkman, 'ok']);
    const vm = install(join(home, 'Library/Java/JavaVirtualMachines/test.jdk/Contents/Home'), 24);
    expect(jdk()).toEqual([vm, 'ok']);
    const java = install(join(brew, 'opt/openjdk@25/libexec/openjdk.jdk/Contents/Home'), 25);
    install(studio, 17);
    expect(jdk()).toEqual([java, 'ok']);
    install(studio, 21);
    expect(jdk()).toEqual([studio, 'ok']);
  } finally {
    vi.unstubAllEnvs();
    rmSync(home, { recursive: true, force: true });
  }
});
