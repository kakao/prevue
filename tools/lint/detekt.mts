import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { SaxesParser } from 'saxes';
import { baselined, names, type Finding, type ReportEntry } from './findings.mts';
import { gradleEnv } from './gradle_jdk.mts';
import { serverViolations } from './io_dependencies.mts';
import { checkNoStraySeeds, checkSeeds, layerBranches, layerPattern, seedExpectations } from './seeds.mts';
import { server, build, mainReports, testReports, reportPath, seeds } from './sources.mts';

const testRules = ['ForbiddenMethodCall/test-sleep', 'ForbiddenMethodCall/test-collect', 'ForbiddenMethodCall/test-delay'];
const kotlin = {
  'ForbiddenMethodCall/domain-blocking': 'kotlin/domain-blocking',
  BlockingFuture: 'kotlin/domain-blocking',
  IgnoredRename: 'kotlin/ignored-rename',
  DiscardedCatchingResult: 'kotlin/bare-runCatching',
  SynchronizedThis: 'kotlin/synchronized-this',
  FormatWithoutLocale: 'kotlin/format-locale',
  UndocumentedEmptyCatch: 'kotlin/empty-catch',
  StringWhenDefault: 'kotlin/when-else-default',
  InjectedDefault: 'kotlin/inject-default',
  FileLength: 'kotlin/file-length',
  DirectDispatchers: 'kotlin/direct-dispatchers',
  HttpTransport: 'layer/http-transport',
  ThreadDevice: 'kotlin/thread-device',
};
const rules: Record<string, string> = {
  ...baselined, ...kotlin, ...names,
  LongMethod: 'metric/long-method', LongParameterList: 'metric/long-parameter-list',
  CyclomaticComplexMethod: 'metric/cyclomatic-complexity', CognitiveComplexMethod: 'metric/cognitive-complexity',
  NestedBlockDepth: 'metric/nested-depth', MaxLineLength: 'metric/line-length',
  UnusedPrivateFunction: 'dead/unused-private-function', UnusedPrivateProperty: 'dead/unused-private-property',
  UnusedPrivateClass: 'dead/unused-private-class', UnusedParameter: 'dead/unused-parameter',
  UnusedImport: 'dead/unused-import', UnreachableCode: 'dead/unreachable-code',
};
const tips: Record<string, string> = {
  'metric/long-method': '함수를 하는 일마다 나눈다',
  'metric/long-parameter-list': '같이 다니는 인자를 한 타입으로 묶는다',
  'metric/cyclomatic-complexity': '분기를 함수 · 표로 나눈다',
  'metric/cognitive-complexity': '중첩을 이른 return · 함수로 편다',
  'metric/nested-depth': '중첩을 이른 return · 함수로 편다',
  'metric/line-length': '줄을 나누거나 식을 이름 붙은 값으로 뺀다',
};

export function reportFindings(xml: string) {
  const entries: ReportEntry[] = [];
  let path: string | undefined;
  const parser = new SaxesParser({xmlns: false});
  parser.on('opentag', ({name, attributes}) => {
    if (name === 'file') path = relative(process.cwd(), resolve(server, attributes.name));
    if (name !== 'error') return;
    const source = attributes.source?.split('.').at(-1);
    const line = Number(attributes.line ?? 1);
    if (!path || !source || !Number.isInteger(line)) throw Error('detekt 보고서의 경로, 규칙, 줄 번호를 확인한다');
    const layer = layerPattern.exec(source);
    const rule = rules[source] ?? (layer ? 'layer/' + layer[1] : 'detekt/' + source);
    const message = (attributes.message ?? '').trim();
    const advice = tips[rule] ? message + ' — ' + tips[rule] : message;
    entries.push({path, line, source, rule, advice});
  });
  parser.on('closetag', ({name}) => { if (name === 'file') path = undefined; });
  parser.write(xml).close();
  return entries;
}

export function detektHint(output: string, offline: boolean) {
  if (output.includes('requires at least JVM runtime version')) return '\nGradle 이 JDK 21 미만에서 떴다 — JDK 21+ 를 깔거나 PREVUE_JDK 로 준다';
  return offline ? '\n이 머신에 detekt 가 아직 없으면 한 번 sh tools/lint.sh --online 으로 받는다' : '';
}

const report = (path: string) => reportFindings(readFileSync(path, 'utf8'));

export async function detektFindings(config: string, online: boolean): Promise<Finding[]> {
  const main = mainReports();
  const tests = testReports();
  const planted = reportPath('core', 'layerSeeds');
  const logic = reportPath('core', 'buildLogic');
  const graph = join(server, build, 'server-graph.json');
  const reports = [...main, ...tests, planted, logic, graph];
  for (const file of reports) rmSync(file, {force: true});
  const args = [
    '-q', '--init-script', join(import.meta.dirname, 'detekt.init.gradle.kts'), '-Pprevue.lintBuildDir=' + build,
    '-Pprevue.layerSeeds=' + resolve(seeds), '--project-cache-dir', build + '/.gradle',
    ...process.env.CI ? ['--no-daemon'] : online ? [] : ['--offline'],
    'detektServerGraph', 'detektMain', 'detektBridge', 'detektTest', 'detektIntegrationTest',
    ':core:detektLayerSeeds', ':core:detektBuildLogic',
  ];
  const result = spawnSync('./gradlew', args, {cwd: server, env: gradleEnv(), encoding: 'utf8', maxBuffer: 32 * 1024 * 1024});
  if (result.error) throw result.error;
  const missing = reports.filter(file => !existsSync(file));
  if (result.status !== 0 || missing.length) {
    const output = (result.stdout + result.stderr).trim();
    const why = missing.length ? '\n누락된 보고서 — ' + missing.join(', ') : '';
    throw Error(`detekt 를 못 돌렸다 (./gradlew ${args.join(' ')})\n${output.split('\n').slice(-15).join('\n')}`
      + detektHint(output, args.includes('--offline')) + why);
  }
  const sourceRules = [...Object.keys(kotlin), ...Object.keys(names)];
  const found = [
    ...main.flatMap(report),
    ...tests.flatMap(report).filter(f => testRules.includes(f.source) || Object.hasOwn(names, f.source)),
    ...report(logic).filter(f => sourceRules.includes(f.source)),
    ...await serverViolations(graph),
  ];
  checkNoStraySeeds(found);
  const seeded = report(planted).filter(f => layerPattern.test(f.source) || sourceRules.includes(f.source));
  checkSeeds(seedExpectations(), seeded, [...layerBranches(config), ...sourceRules]);
  return found;
}
