import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { comments, kindOf, renames, touchedFiles } from '../../tools/lint/changes.mts';
import { commentFindings, kotlinComments, shellComments } from '../../tools/lint/comments.mts';

const kt = 'src/server/outbound/src/main/kotlin/prevue/outbound/A.kt';
const ktTest = 'src/server/app/src/test/kotlin/prevue/server/ATest.kt';
const entry = 'src/mcp/bin/prevue-mcp';
const launcher = 'src/launcher/src/plan.ts';
const viewer = 'src/clients/viewer/src/';

function flagged(text: string, lines: number[] = [], previous = '', shell = false) {
  const found = commentFindings(shell ? entry : kt, text, new Set(lines), previous,
    shell ? shellComments : kotlinComments, shell ? 'shell' : 'kotlin');
  return { added: found.filter(f => f.rule === 'comment/new').map(f => f.line),
    stale: found.filter(f => f.rule === 'comment/stale').map(f => f.line) };
}

test('문자열과 문자 리터럴을 건너뛰고 템플릿의 코드와 중첩 주석은 읽는다', () => {
  const text = 'val a = "x // y ${f("z")} w" // 꼬리\n/* 둘\n째 */ val b = """r "q" s"""\n';
  assert.deepEqual([...kotlinComments(text)], [[1,'// 꼬리'],[2,'/* 둘'],[3,'째 */ val b = """r "q" s"""']]);
  assert.deepEqual([...kotlinComments("val c = 'x\nval d = 1 // 끝\n")], [[2, '// 끝']]);
  assert.deepEqual([...kotlinComments('val a = "// 아님 /* 아님 */"\n')], []);
  assert.deepEqual([...kotlinComments('val a = "${foo( /* 주석 */ "a")}"').keys()], [1]);
  assert.deepEqual([...kotlinComments('/* a /* b */\nc */').keys()], [1,2]);
});

test('주석 묶음, KDoc, 줄끝, 블록을 표시하고 한 줄 외부와 도구 지시문을 허용한다', () => {
  const text = '/** 역할 */\nclass A {\n    val a = 1 // 끝\n\n    // 첫 줄\n    // 둘째 줄\n    fun f() = a\n}\n/*\n 여러 줄\n*/\n';
  assert.deepEqual(flagged(text).stale, [1,3,5,9]);
  assert.deepEqual(flagged('// 외부: layoutlib\nval a = 1\n//noinspection Unused\nval b = 2\n').stale, []);
  assert.deepEqual(flagged('// 외부: 첫 줄\n// 둘째 줄\nval a = 1\n').stale, [1]);
  assert.deepEqual(flagged('// 생성물이다. x 로 만든다\n// 속 주석\nval a = 1\n').stale, []);
  assert.deepEqual(flagged('// 새\nval a = 1\n// 옛\n', [1]), {added:[1], stale:[3]});
});

test('옆 코드만 바뀐 줄과 이전 문구는 새 주석이 아니다', () => {
  const old = 'val a = f(1)   // 기존 이유\n';
  assert.deepEqual(flagged('val a = f(2)   // 기존 이유\n', [1], old).added, []);
  assert.deepEqual(flagged('val a = f(2)   // 고친 이유\n', [1], old).added, [1]);
  assert.deepEqual(flagged('// 머리\nval a = 1 // 꼬리\n/** 문서 */\nval b = 2\n', [1,2,3,4]).added, [1,2,3]);
  assert.deepEqual(flagged('// 외부: 첫 줄\n// 이어지는 줄\nval a = 1\n', [1,2,3]).added, [1,2]);
  assert.deepEqual(flagged('val u = "http://x" // 외부: 코드 뒤 꼬리\n', [1]).added, []);
  assert.deepEqual(flagged('val u = "http://x" // 외부 사실이 아니다\n', [1]).added, [1]);
});

test('셸 인용, 본문, 명령 치환, 여러 줄 안의 샵은 주석이 아니다', () => {
  const text = ['#!/bin/bash', 'echo "$#" ${#x} "a # b" \'c # d\'', 'cat <<EOF', '# heredoc 본문', 'EOF',
    "cat <<-'END'", '\t# 들여쓴 본문', '\tEND', 'x=a#b', 'echo 1 # 끝', '  # 홀로'].join('\n');
  assert.deepEqual([...shellComments(text).keys()], [1,10,11]);
  assert.deepEqual([...shellComments("x=\"$(sed 's/\"a\"/b/' f)\"\n# 밖\ny=\"$(( 1 + (2) ))\" # 끝\nz=\"#아님\"\n").keys()], [2,3]);
  assert.deepEqual([...shellComments('x="a\n# 안\nb"\n# 밖\n')], [[4,'# 밖']]);
});

test('셸은 첫 shebang, 지시문, 외부 사실 한 줄, 생성물만 제외한다', () => {
  const result = (text: string, lines: number[] = [], previous = '') => flagged(text, lines, previous, true);
  assert.deepEqual(result('#!/bin/bash\n# 머리\nset -u\nf() { :; } # 끝\n', [1,2,3,4]).added, [2,4]);
  assert.deepEqual(result('# 머리\nset -eu\n', [1,2], '# 머리\nset -u\n').added, []);
  assert.deepEqual(result('# 고친 머리\nset -u\n', [1], '# 머리\nset -u\n').added, [1]);
  assert.deepEqual(result('#!/bin/bash\nset -u\n#! 주의\n', [1,2,3]).added, [3]);
  assert.deepEqual(result('#!/bin/sh\n# 첫 줄\n# 둘째 줄\nset -u\necho 1 # 끝\n').stale, [2,5]);
  assert.deepEqual(result('#!/bin/sh\n\n# shellcheck disable=SC2086\nset -u\n# 외부: macOS\n').stale, []);
  assert.deepEqual(result('x=1\n# 외부: 첫 줄\n# 둘째 줄\n').stale, [2]);
  assert.deepEqual(result('# 생성물이다. x 로 만든다\n# 속 주석\nx=1\n').stale, []);
  assert.deepEqual(result('# 새\nx=1\n# 옛\n', [1]), {added:[1], stale:[3]});
});

test('소스와 테스트 범위를 구분하고 번들, 생성 타입, 자원은 제외한다', () => {
  for (const name of ['core', 'inbound/http', 'inbound/watcher', 'outbound','json','app','build-logic']) {
    assert.equal(kindOf(`src/server/${name}/src/main/kotlin/prevue/A.kt`), 'kotlin');
  }
  assert.equal(kindOf(kt), 'kotlin');
  assert.equal(kindOf(ktTest), 'kotlin-test');
  for (const path of [viewer+'a.tsx', 'src/clients/viewer/stories/a.stories.tsx', 'src/clients/viewer/lint/a.mjs']) assert.equal(kindOf(path), 'viewer');
  for (const path of ['plugin/bin/prevue-mcp', entry, 'tools/stop-worktree.py']) assert.equal(kindOf(path), 'shell');
  for (const path of ['tools/dev_client.mts','tools/setup-offline.mts','tools/fixture-warmup.mts','tools/stop-worktree.mts',
    'src/clients/agent/src/main.ts','src/mcp/src/a.ts',launcher]) assert.equal(kindOf(path), 'typescript');
  for (const path of ['tests/lint/layer/prevue/A.kt','src/clients/viewer/node_modules/x/a.js',viewer+'a.d.ts',
    'plugin/runtime/help/wait.txt','src/mcp/help/wait.txt','plugin/runtime/launcher/index.js',
    'src/server/daemon/src/main/kotlin/prevue/daemon/Main.kt','src/server/domain/src/main/kotlin/prevue/domain/A.kt']) {
    assert.equal(kindOf(path), undefined, path);
  }
});

test('이동한 본체와 브리지는 옛 경로로 연결하고 모호한 이름은 짝짓지 않는다', () => {
  for (const [old, target] of [
    ['src/main/kotlin/', 'app/src/main/kotlin/'],
    ['plugin/src/main/kotlin/', 'app/src/main/kotlin/'],
    ['plugin/daemon/src/main/kotlin/', 'app/src/main/kotlin/'],
    ['plugin/daemon/src/bridge/kotlin/', 'app/src/bridge/kotlin/'],
    ['plugin/daemon/entity/src/main/kotlin/', 'core/src/main/kotlin/'],
    ['plugin/daemon/adapter/entry/src/main/kotlin/', 'inbound/http/src/main/kotlin/'],
    ['plugin/daemon/app/src/bridge/kotlin/', 'app/src/bridge/kotlin/'],
  ]) {
    const path = 'src/server/' + target + 'A.kt';
    const previous = old + 'A.kt';
    const added = {status:'A', path};
    const deleted = {status:'D', path:previous};
    assert.equal(renames([deleted, added]).get(path), previous);
    assert.equal(renames([deleted, added, {status:'D', path:old+'other/A.kt'}]).size, 0);
    assert.equal(renames([added, {status:'D', path:'fixtures/x/A.kt'}]).size, 0);
  }
  const from = 'plugin/daemon/adapter/src/main/kotlin/Old.kt';
  assert.equal(renames([{status:'R097', path:kt, from}]).get(kt), from);
});

function repo(t: TestContext) {
  const cwd = process.cwd();
  const root = mkdtempSync(join(tmpdir(),'lint-changes-'));
  process.chdir(root);
  t.after(() => {process.chdir(cwd); rmSync(root,{recursive:true,force:true});});
  function git(...args: string[]) {
    return execFileSync('git',['-c','user.email=lint@test','-c','user.name=lint','-c','commit.gpgsign=false',
      '-c','core.hooksPath=/dev/null',...args], {encoding:'utf8'}).trim();
  }
  function write(path: string, text: string) {
    mkdirSync(dirname(path), {recursive:true});
    writeFileSync(path, text);
  }
  git('init','-q');
  return {git, write, commit() {
    git('add', '-A');
    git('commit','-qm','base');
    return git('rev-parse','HEAD');
  }};
}

test('이름만 바꾸면 제외하고 삭제만 한 파일과 새 파일까지 검사한다', t => {
  const {git, write, commit} = repo(t);
  for (const name of ['moved','edited','trimmed','same']) write(viewer+name+'.ts', 'export const a = 1;\nexport const b = 2;\n');
  write('viewer-src/src/old.ts', 'export const a = 1;\n');
  const base = commit();
  git('mv', viewer+'moved.ts', viewer+'renamed.ts');
  git('mv', 'viewer-src/src/old.ts',viewer+'old.ts');
  write(viewer+'edited.ts', 'export const a = 3;\nexport const b = 2;\n');
  write(viewer+'trimmed.ts','export const a = 1;\n');
  write('src/clients/viewer/assets/tokens.css',':root { --a: 1px; }\n');
  write(viewer+'fresh.css','.a {}\n');
  write(kt,'val a = 1\n');
  assert.deepEqual(touchedFiles(base).touched,[kt,viewer+'edited.ts',viewer+'trimmed.ts',viewer+'fresh.css'].sort());
});

test('셸과 TypeScript의 기존 주석과 새 주석을 한 번씩만 보고하고 문자열과 지시문은 제외한다', async t => {
  const {git, write, commit} = repo(t);
  write(launcher, '// 옛\nconst x = 1;\n');
  write(entry,'#!/bin/sh\n# 옛\nset -u\n');
  write('src/launcher/src/same.ts', '// 닿지 않음\nconst z = 1;');
  write('src/launcher/src/moved.ts', '// 옮기기만 함\nconst moved = 2;');
  write('plugin/bin/prevue-mcp','#!/bin/sh\n# 옛\nset -u\n');
  const base = commit();
  git('mv','src/launcher/src/moved.ts','src/launcher/src/renamed.ts');
  write(launcher, '// 옛\nconst x = "// 문자열";\n// 새\nconst y = 1;\n// @ts-expect-error\nz();\n// 외부: JVM\n');
  write(entry, '#!/bin/sh\n# 옛\nset -eu\n');
  write('plugin/bin/prevue-mcp', '#!/bin/sh\n# 옛\nset -eu\n');
  assert.deepEqual((await comments(base)).map(f => [f.path,f.line,f.rule]), [
    [launcher,3,'comment/new'], [launcher,1,'comment/stale'], [entry,2,'comment/stale'],
  ]);
  write(launcher, 'const x = "열린 채\n');
  await assert.rejects(comments(base), /주석을 읽지 못했다/);
});

test('구운 사본을 두고 원본을 이동할 때 옛 문구는 새 주석이 아니다', async t => {
  const {git,write,commit} = repo(t);
  const old = Array.from({length:8}, (_,i) => `// 이유 ${i}\nconst v${i} = ${i};\n`).join('');
  write('plugin/runtime/legacy.ts',old);
  const base = commit();
  unlinkSync('plugin/runtime/legacy.ts');
  write('plugin/runtime/launcher/index.js',old);
  write(launcher,old + 'const w = 9;\n');
  git('add','-A');
  assert.ok(!(await comments(base)).some(f => f.rule === 'comment/new'));
});
