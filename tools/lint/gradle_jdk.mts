import { realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { binary } from '../../src/launcher/src/common.ts';
import { jdk, version } from '../../src/launcher/src/java.ts';

function shellJdk() {
  if (process.env.JAVA_HOME) return process.env.JAVA_HOME;
  for (const folder of (process.env.PATH ?? '').split(':')) {
    const java = join(folder, 'java');
    if (binary(java)) return dirname(dirname(realpathSync(java)));
  }
}

export function gradleJavaHome() {
  const current = shellJdk();
  if (current && (version(current) ?? 0) >= 21) return;
  const [home, state] = jdk();
  if (state === 'ok' || state === 'PREVUE_JDK') return home;
}

export function gradleEnv() {
  const home = gradleJavaHome();
  return home ? { ...process.env, JAVA_HOME: home } : { ...process.env };
}

if (import.meta.main) console.log(gradleJavaHome() ?? '');
