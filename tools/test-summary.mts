import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SaxesParser } from 'saxes';

export function suite(xml: string) {
  const parser = new SaxesParser();
  let attributes: Record<string, string> | undefined;
  const cases: Array<{ name: string; skipped: boolean; problem: string }> = [];
  let collecting = '',
    message = '',
    output = '';
  const add = (chunk: string) => {
    if (collecting === 'system-out') output += chunk;
    if (collecting === 'failure' || collecting === 'error') message += chunk;
  };
  parser.on('text', add);
  parser.on('cdata', add);
  parser.on('opentag', ({ name, attributes: attrs }) => {
    if (name === 'testsuite') attributes = attrs;
    if (name === 'testcase') cases.push({ name: attrs.name, skipped: false, problem: '' });
    if (name === 'skipped') cases.at(-1)!.skipped = true;
    if (['system-out', 'failure', 'error'].includes(name)) {
      collecting = name;
      message = (attrs.message ?? '') + '\n';
    }
  });
  parser.on('closetag', ({ name }) => {
    if (name === 'failure' || name === 'error') cases.at(-1)!.problem = message.trim().split(/\r?\n/)[0].trim() || name;
    if (name === collecting) collecting = '';
  });
  parser.write(xml).close();
  if (!attributes) throw Error('Missing testsuite');
  const count = (key: string) => {
    const value = attributes![key] ?? '0';
    if (!/^\d+$/.test(value)) throw Error('Invalid ' + key);
    return Number(value);
  };
  const { name, timestamp = '?' } = attributes;
  return {
    name,
    timestamp,
    tests: count('tests'),
    skipped: count('skipped'),
    failures: count('failures'),
    errors: count('errors'),
    cases,
    output,
  };
}

export function summarize(suites: ReturnType<typeof suite>[], mode = '', coordinate = '', print = console.log) {
  if (!suites.length) {
    print('No test result XML files');
    return 2;
  }
  let tests = 0,
    skipped = 0,
    failed = 0;
  for (const row of suites) {
    tests += row.tests;
    skipped += row.skipped;
    failed += row.failures + row.errors;
    print(
      row.name +
        '  tests=' +
        row.tests +
        ' failures=' +
        row.failures +
        ' errors=' +
        row.errors +
        ' skipped=' +
        row.skipped +
        '  ' +
        row.timestamp,
    );
    const broken = row.cases.filter((item) => item.problem);
    if (broken.length)
      print(
        '  ✗ ' +
          broken[0].name +
          ' — ' +
          broken[0].problem +
          (broken.length > 1 ? '  (외 ' + (broken.length - 1) + '건)' : ''),
      );
  }
  if (!mode) return failed ? 1 : 0;
  const cases = suites.flatMap((row) => row.cases);
  print('classes ' + suites.length + ' · tests ' + tests + ' · skipped ' + skipped);
  if (!tests || skipped || cases.some((c) => c.skipped) || tests !== cases.length) {
    print('::error::Integration tests were missing or skipped');
    return 1;
  }
  if (mode === '--latest-compose') {
    const seen = suites
      .flatMap((row) => row.output.split('\n'))
      .filter((line) => line.includes('[pearl] getViewInfos$'));
    print(seen.join('\n'));
    if (
      cases.length !== 3 ||
      !coordinate ||
      seen.some((line) => line.includes('getViewInfos$ui_tooling ')) ||
      !seen.some((line) => line.includes(coordinate))
    ) {
      print('::error::Expected three render tests with ' + coordinate);
      return 1;
    }
  }
  return failed ? 1 : 0;
}

if (import.meta.main) {
  const arg = process.argv[2] ?? '';
  const mode = ['--integration', '--latest-compose'].includes(arg) ? arg : '';
  const folder = arg && !mode ? arg : join(import.meta.dirname, '../src/server/app/build/test-results/integrationTest');
  const suites = globSync('TEST-*.xml', { cwd: folder })
    .sort()
    .map((file) => suite(readFileSync(join(folder, file), 'utf8')));
  if (!suites.length) {
    console.log('결과 XML이 없다 — ' + folder);
    process.exitCode = 2;
  } else process.exitCode = summarize(suites, mode, process.env.COORDINATE);
}
