import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { reportFindings } from '../../tools/lint/detekt.mts';
import { applyBaseline, baselineFiles, readBaseline, summary, type Finding } from '../../tools/lint/findings.mts';
import { checkNoStraySeeds, checkSeeds, emptyIncludes, globRegex, layerBranches, pathGlobs, seedExpectations } from '../../tools/lint/seeds.mts';
import { configPath, kotlinFiles, mainReports, readLayers, roots, testRoots } from '../../tools/lint/sources.mts';

const clock = 'clock/direct-read';
const sleep = 'test/sleep';
const live = 'src/server/core/src/main/kotlin/prevue/application/service/LivePreview.kt';
const server = 'src/server/app/src/test/kotlin/prevue/server/ServerTest.kt';
const found = (path: string, rule: string, ...lines: number[]) => lines.map(line => ({path, rule, line, advice:'x'}));
const judge = (items: Finding[], text: string, index = 0) =>
  applyBaseline(items, readBaseline(text, baselineFiles[index])).map(f => [f.path, f.line, f.rule]);

test('시계와 대기 기준선은 파일과 규칙별 개수를 대조한다', () => {
  const baseline = `# 머리\n${live} ${clock} 2\n${server} ${sleep} 1\n`;
  assert.deepEqual(judge([...found(live, clock, 3,9), ...found(server,sleep,4)], baseline), []);
  assert.deepEqual(judge(found(live,clock,3,5,9), `${live} ${clock} 2`), [3,5,9].map(n => [live,n,clock]));
  assert.deepEqual(judge(found(server,sleep,7), ''), [[server,7,sleep]]);
  assert.deepEqual(judge(found(live,clock,3), baseline), [[baselineFiles[0].file,2,clock], [baselineFiles[0].file,3,sleep]]);
  assert.deepEqual(judge(found(live,'layer/application',1), ''), [[live,1,'layer/application']]);
});

test('중복, 누락, 불명확한 기준선과 0을 거부한다', () => {
  for (const bad of ['clock/direct-read', 'layer/application 1', clock + ' 0', clock + ' 1\n' + live + ' ' + clock + ' 2']) {
    assert.throws(() => readBaseline(live+' '+bad));
  }
});

test('이름 기준선은 이름 갈래만 반영한다', () => {
  const name = 'name/meaningless';
  const text = `${live} ${name} 1`;
  assert.deepEqual(judge([...found(live,name,4,8), ...found(live,clock,2)], text, 1), [[live,2,clock], [live,4,name], [live,8,name]]);
  assert.deepEqual(judge([], text, 1), [[baselineFiles[1].file,1,name]]);
  assert.throws(() => readBaseline(live + ' ' + clock + ' 1', baselineFiles[1]));
});

test('층 목록은 마지막 속성을 따르고 중첩 경로 보고서는 충돌하지 않는다', () => {
  assert.deepEqual(readLayers('# 주석\nprevue.layers=application, adapter/infra\nother=1\n'), ['application','adapter/infra']);
  assert.deepEqual(readLayers('  prevue.layers = a,b,\n'), ['a','b']);
  assert.deepEqual(readLayers('prevue.layers:a\nprevue.layers=b\n'), ['b']);
  assert.deepEqual(readLayers('prevue.layers a\n'), ['a']);
  for (const text of ['other=1', '# prevue.layers=a', '!prevue.layers=a', 'prevue.layers=,', 'prevue.layersx=a']) {
    assert.throws(() => readLayers(text));
  }
  const reports = mainReports(['a/infra','b/infra']);
  for (const name of ['a','b']) assert.ok(reports.includes(`src/server/build/lint/${name}/infra/reports/detekt/main.xml`));
  assert.equal(reports.length, new Set(reports).size);
  for (const root of roots) assert.ok(kotlinFiles([root]).length, root);
});

test('테스트 소스는 테스트에 한정된 glob만 충족한다', () => {
  const config = "style:\n  ForbiddenImport/a:\n    includes: ['**/prevue/application/**']\n  ForbiddenMethodCall/b:\n    includes: ['**/src/test/**']\n";
  const tests = ['src/server/app/src/test/kotlin/prevue/application/service/TabsTest.kt'];
  assert.deepEqual(emptyIncludes(config, [], tests).map(f => f.line), [3]);
  assert.deepEqual(emptyIncludes(config, [live]).map(f => f.line), [5]);
  assert.equal(globRegex('**/service/*.kt').test(live), true);
  assert.equal(globRegex('src/*/LivePreview.kt').test(live), false);
});

test('다중행 목록, 비어 있는 glob, 지원하지 않는 표기법을 구분한다', () => {
  const config = `style:
  ForbiddenImport/core:
    includes: ['**/prevue/application/**']
  ForbiddenImport/technology:
    includes: ['**/prevue/inbound/http/controller/**',
               "**/prevue/outbound/render/**"]
    excludes: ['**/prevue/domain/**']
    forbiddenImports:
      - { value: 'java.awt.*', reason: 'x' }
  ForbiddenImport/block:
    includes:
      - '**/prevue/application/**'
  ForbiddenImport/relative:
    includes: ['src/server/core/**', '**/prevue/{application,inbound}/**']`;
  const errors = emptyIncludes(config, [live, 'src/server/inbound/http/src/main/kotlin/prevue/inbound/http/controller/http/HttpGateway.kt']);
  assert.deepEqual(errors.map(f => f.line), [6,7,11,14,14]);
  assert.match(errors[0].advice, /render/);
  assert.match(errors[2].advice, /\[\.\.\.\]/);
  assert.match(errors[3].advice, /\*\*\//);
});

test('실제 설정에서 모든 glob이 파일을 고르고 갈래마다 심은 위반이 있다', () => {
  const config = readFileSync(configPath,'utf8');
  assert.ok(pathGlobs(config).length > 10);
  assert.deepEqual(emptyIncludes(config, kotlinFiles(roots), kotlinFiles(testRoots)), []);
  const branches = layerBranches(config);
  assert.ok(branches.length > 10);
  const expected = seedExpectations();
  for (const [folder,line,source] of [
    ['inbound/http/controller/http',5,'ForbiddenImport/http'],
    ['application/service',4,'ForbiddenImport/core'],
    ['inbound/http/controller',6,'ForbiddenImport/controller'],
  ]) assert.ok(expected.some(f => f.path === `tests/lint/layer/prevue/${folder}/Seed.kt` && f.line === line && f.source === source));
  assert.ok(!expected.some(f => f.path.endsWith('bindings/Seed.kt')));
  checkSeeds(expected, expected, branches);
  assert.throws(() => checkSeeds(expected, [], branches), /하나도 실리지 않았다/);
  assert.throws(() => checkSeeds(expected, expected, [...branches, 'ForbiddenImport/future']), /심은 위반이 없는/);
});

test('전용 태스크의 누락, 과잉, 중복과 본 검사에 섞인 위반을 모두 거부한다', () => {
  const item = {path:'a.kt', line:3, source:'ForbiddenImport/http'};
  const other = {...item, source:'ForbiddenImport/technology'};
  assert.throws(() => checkSeeds([item,{...item,line:4}], [item, other], []), /못 잡았다.*a.kt:4.*http\n더 잡았다.*a.kt:3.*technology/);
  assert.throws(() => checkSeeds([item], [item,item], []), /더 잡았다/);
  assert.throws(() => checkNoStraySeeds(found('tests/lint/layer/prevue/server/Seed.kt','layer/server',3)), /전용 태스크/);
  checkNoStraySeeds(found(live, 'detekt/X',1));
});

test('XML에서 규칙, 상대 경로, 엔티티와 처방을 읽고 깨진 입력을 거부한다', () => {
  const xml = `<checkstyle><file name="core/A.kt">
    <error source="detekt.ForbiddenMethodCall/clock" message="a &amp; b" line="7"/>
    <error source="detekt.LongMethod" message="long"/>
    <error source="detekt.ForbiddenImport/core" message="bad"/>
    <error source="detekt.UnusedImport" message="unused"/>
    <error source="detekt.FileLength" message="length"/>
    <error source="detekt.Unknown" message="other"/>
  </file></checkstyle>`;
  const entries = reportFindings(xml);
  assert.deepEqual(entries[0], {path:'src/server/core/A.kt',line:7,source:'ForbiddenMethodCall/clock',rule:clock,advice:'a & b'});
  assert.match(entries[1].advice, /함수/);
  assert.deepEqual(entries.map(e=>e.rule), [clock,'metric/long-method','layer/core','dead/unused-import','kotlin/file-length','detekt/Unknown']);
  assert.equal(summary(entries, 'HEAD'), '위반 6 (kotlin 1 · metric 1 · dead 1 · layer 1 · clock 1 · detekt 1) (기준 HEAD)');
  assert.throws(() => reportFindings('<checkstyle>'));
  assert.throws(() => reportFindings('<error line="x"/>'));
});
