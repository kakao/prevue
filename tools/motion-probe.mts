import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { version, jdk } from '../src/launcher/src/java.ts';
import { root } from './dev_client.mts';
import { capture } from './measure.mts';

function gradleEnv() {
  const java = process.env.PATH?.split(':')
    .map((p) => join(p, 'java'))
    .find((p) => existsSync(p));
  const home = process.env.JAVA_HOME || (java && dirname(dirname(realpathSync(java))));
  if (home && (version(home) ?? 0) >= 21) return process.env;
  const [found, state] = jdk();
  return ['ok', 'PREVUE_JDK'].includes(state) ? { ...process.env, JAVA_HOME: found } : process.env;
}
export function results(output: string, xml: string) {
  const entities: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
  for (const [, body] of xml.matchAll(/<system-out\b[^>]*>((?:<!\[CDATA\[[\s\S]*?\]\]>|[^<])*)<\/system-out>/g)) {
    output +=
      '\n' +
      body.replace(
        /<!\[CDATA\[([\s\S]*?)\]\]>|&(lt|gt|amp|quot|apos|#x[\da-fA-F]+|#\d+);/g,
        (_, data, key) => data ?? entities[key] ?? String.fromCodePoint(Number(key.slice(1).replace(/^x/, '0x')))
      );
  }
  return output.split('\n').flatMap((line) => {
    const prefix = 'MOTION_PROBE_JSON:',
      i = line.indexOf(prefix);
    return i < 0 ? [] : [JSON.parse(line.slice(i + prefix.length))];
  });
}
if (import.meta.main) {
  const { values } = parseArgs({
    options: {
      frames: { type: 'string', default: '60' },
      scenario: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    console.log('node tools/motion-probe.mts [--frames 60] [--scenario <테스트 메서드>]');
    process.exit(0);
  }
  if (!Number.isInteger(Number(values.frames))) throw Error('--frames');
  const cwd = join(root, 'src/server'),
    name = 'prevue.server.MotionProbe';
  const file = join(cwd, 'app/build/test-results/integrationTest/TEST-' + name + '.xml');
  const run = await capture(
    './gradlew',
    [
      ':app:integrationTest',
      '-Pmanual',
      '--tests',
      values.scenario ? name + '.' + values.scenario : name,
      '-Dprevue.probe.frames=' + values.frames,
      '--rerun',
      '--console=plain',
    ],
    { cwd, env: gradleEnv() }
  );
  const output = run.stdout + '\n' + run.stderr;
  const rows = run.code ? [] : results(output, existsSync(file) ? readFileSync(file, 'utf8') : '');
  if (!rows.length) {
    console.error(output);
    process.exitCode = run.code || 1;
  } else for (const row of rows) console.log(JSON.stringify(row));
}
