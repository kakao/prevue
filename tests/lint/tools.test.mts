import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test, type TestContext } from 'node:test';
import { detektHint } from '../../tools/lint/detekt.mts';
import { strayReadmes } from '../../tools/lint/findings.mts';

function temp(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'lint-'));
  t.after(() => rmSync(root, {recursive:true, force:true}));
  return root;
}

const pin = readFileSync('.node-version', 'utf8').trim();
const major = pin.split('.')[0];
const check = (folders: string[], ...args: string[]) => spawnSync('/bin/sh', [resolve('tools/lint/node_version.sh'), ...args],
  {encoding:'utf8', env: {...process.env, PATH: folders.join(':')}});
function node(root: string, name: string, version?: string) {
  const dir = join(root, name);
  mkdirSync(dir);
  writeFileSync(join(dir, 'node'), '#!/bin/sh\n' + (version ? 'echo v' + version : 'exit 1') + '\n', {mode:0o755});
  return dir;
}

test('개발판은 고정값의 큰 판만 일치하면 된다', t => {
  const root = temp(t);
  assert.match(pin, /^\d+\.\d+\.\d+$/);
  for (const v of [pin, major+'.0.0', major+'.99.9']) {
    assert.equal(check([node(root, v, v)]).status, 0);
  }
  for (const v of ['20.9.0', '2.6.13', major + '0.0.0']) {
    const result = check([node(root,v,v)]);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    for (const text of [v, major+'.x', pin, '깔고']) assert.ok(result.stderr.includes(text));
  }
});

test('node 없음과 버전 조회 실패를 구분한다', t => {
  const root = temp(t);
  assert.match(check([root]).stderr, /node 가 PATH 에 없다/);
  assert.match(check([node(root, 'bad')]).stderr, /판을 말하지 못한다/);
});

test('응답이 멈춘 후보마다 한 번만 기다리고 다음 설치본을 안내한다', t => {
  const root = temp(t);
  const script = join(root, 'tools/lint/node_version.sh');
  mkdirSync(join(root, 'tools/lint'), {recursive:true});
  writeFileSync(join(root, '.node-version'), pin + '\n');
  const source = readFileSync('tools/lint/node_version.sh', 'utf8');
  writeFileSync(script, source.replace('/bin/sleep 10 ', '/bin/sleep 0.6 '));
  const stalled = ["first one's", 'second'].map(name => {
    const folder = node(root, name);
    writeFileSync(join(folder, 'node'), `#!/bin/sh
echo "$0" >> "$LOG"
echo v${pin}
trap '' TERM
/bin/sleep 6
`);
    return folder;
  });
  const log = join(root, 'attempts');
  const good = node(root, 'good', pin);
  const result = spawnSync('/bin/sh', [script], {
    encoding:'utf8', env: {...process.env, PATH:[...stalled, good].join(':'), LOG:log}, timeout:5000,
  });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /판을 말하지 못한다/);
  assert.ok(result.stderr.includes(good), result.stderr);
  assert.deepEqual(readFileSync(log, 'utf8').trim().split('\n'), stalled.map(folder => join(folder, 'node')));
});

test('뒤쪽 경로의 설치본으로 재실행할 수 있는 인용된 명령을 안내한다', t => {
  const root = temp(t);
  const folders = [node(root, 'old', '20.9.0'), node(root, "new one's", pin)];
  const output = check(folders, '/bin/sh', '-c', "node --version; printf '%s' xyz").stderr;
  const command = output.split('다시 돌린다: ')[1].trim();
  const result = spawnSync('/bin/sh', ['-c', command], {env:{...process.env, PATH:folders[0]}, encoding:'utf8'});
  assert.equal(result.stdout, 'v' + pin + '\nxyz', result.stderr);
  assert.match(check(folders).stderr.trim(), /:"\$PATH"$/);
});

function jdk(root: string, name: string, version?: string) {
  const home = join(root, name);
  mkdirSync(join(home, 'bin'), {recursive:true});
  writeFileSync(join(home, 'bin/java'), '#!/bin/sh\n', {mode:0o755});
  if (version) writeFileSync(join(home, 'release'), 'JAVA_VERSION="' + version + '"');
  return home;
}

function chosen(root: string, overrides: NodeJS.ProcessEnv) {
  const env = {...process.env, JAVA_HOME:'', PREVUE_JDK:'', PREVUE_JDK_SEARCH:join(root,'*'), PATH:'', ...overrides};
  const result = spawnSync(process.execPath, ['tools/lint/gradle_jdk.mts'], {encoding:'utf8', env});
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

test('서버 빌드는 21 이상이면 유지하고 낮거나 알 수 없는 JDK만 교체한다', t => {
  const root = temp(t);
  const old = jdk(root, 'old', '17.0.2');
  assert.equal(chosen(root, {JAVA_HOME:old}), '');
  const supported = jdk(root, 'supported', '21.0.8');
  assert.equal(chosen(root, {JAVA_HOME:old}), supported);
  assert.equal(chosen(root, {JAVA_HOME:old, PREVUE_JDK:'/chosen'}), '/chosen');
  assert.equal(chosen(root, {PATH:join(jdk(root, 'stub'), 'bin')}), supported);
  jdk(root, 'new', '25.0.2');
  assert.equal(chosen(root, {JAVA_HOME:supported}), '');
  assert.equal(chosen(root, {PATH:join(supported, 'bin')}), '');
});

test('JVM 오류에는 다운로드를 안내하지 않는다', () => {
  const hint = detektHint('Dependency requires at least JVM runtime version 21.', true);
  assert.match(hint, /JDK 21/);
  assert.doesNotMatch(hint, /--online/);
  assert.match(detektHint('', true), /--online/);
  assert.equal(detektHint('', false), '');
});

test('README는 루트 두 벌과 픽스처의 첫 단계만 허용한다', () => {
  const allowed = ['README.md', 'README.ko.md', 'fixtures/pearl/README.md', 'fixtures/pearl-kmp/README.md',
    'fixtures/kmp-legacy/README.md', 'CHANGELOG.md', 'notREADME.txt', 'tools/readme-shots.mjs', 'assets/README.png'];
  const bad = ['readme.md','docs/README.en.md','README.en.md','tools/Readme_old.md','src/clients/viewer/README.md',
    'tools/release-hero/README.md','prototypes/design-system/layout/README.md','fixtures/README.md','fixtures/pearl/app/README.md'];
  const findings = strayReadmes([...allowed, ...bad]);
  assert.deepEqual(findings.map(f => f.path), bad.sort());
  assert.equal(findings[0].rule, 'doc/readme');
  for (const place of ['dev-skills-src/coding.md', '스크립트 머리말', '결정 기록']) assert.ok(findings[0].advice.includes(place));
});
