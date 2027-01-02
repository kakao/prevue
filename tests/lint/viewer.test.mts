import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { test, type TestContext } from 'node:test';
import { checkDependencies, checkViewer, packages } from '../../tools/lint/viewer.mts';

function tree(t: TestContext, files: Record<string,string>) {
  const root = mkdtempSync(join(tmpdir(), 'lint-viewer-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive:true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

test('다운로드가 불완전하거나 누락된 패키지를 확인한다', async t => {
  assert.throws(() => checkDependencies(tree(t, {})), /npm ci/);
  const files: Record<string,string> = {};
  for (const name of packages) {
    files[`node_modules/${name}/package.json`] = '{"exports": {".": {"types": "./t.d.ts", "default": "./lib/index.mjs"}}}';
    files[`node_modules/${name}/lib/index.mjs`] = '';
  }
  checkDependencies(tree(t, files));
  files['node_modules/jszip/package.json'] = '{"main":"./lib/index"}';
  assert.throws(() => checkDependencies(tree(t, files)), /jszip/);
  files['node_modules/jszip/lib/index.js'] = '';
  checkDependencies(tree(t, files));
  checkDependencies();
  const missing = {...files};
  delete missing['node_modules/stylelint/package.json'];
  assert.throws(() => checkDependencies(tree(t, missing)), /stylelint/);
  delete files['node_modules/eslint/lib/index.mjs'];
  assert.throws(() => checkDependencies(tree(t, files)), /eslint/);
  files['node_modules/eslint/package.json'] = '{"main": "./lib/';
  assert.throws(() => checkDependencies(tree(t, files)), /eslint/);
  await assert.rejects(checkViewer('.', () => {throw Error('의존 없음');}), /의존 없음/);
});

test('간격 위반은 경로, 줄, 규칙, 처방으로 돌려준다', async t => {
  const path = 'src/clients/viewer/static/a.css';
  const found = await checkViewer(tree(t, {[path]: '.a {\n  padding: 12px;\n}\n', 'src/clients/viewer/src/app/b.ts':'export const b = 1;\n'}));
  assert.deepEqual(found.map(f => [f.path, f.line, f.rule]), [[path, 2, 'viewer/raw-space']]);
  assert.match(found[0].advice, /^간격 날값 12px — --space-\*/);
});

test('뷰어 경계와 훅도 날값과 함께 잡는다', async t => {
  const found = await checkViewer(tree(t, {
    'src/clients/viewer/src/features/open/index.ts': '',
    'src/clients/viewer/src/shared/lib/format.ts': "import '../../features/open';\ndocument.title",
    'src/clients/viewer/src/shared/ui/Panel.tsx': "new EventSource('/events')",
    'src/clients/viewer/static/a.css': '.a { padding: 10px }',
    'src/clients/viewer/stories/a.ts': "import {useEffect as run} from 'react'; run(fn)",
  }));
  assert.deepEqual(found.map(f => [basename(f.path), f.line, f.rule]), [
    ['format.ts',1,'fsd/forbidden-imports'], ['format.ts',2,'architecture/pure-logic'],
    ['Panel.tsx',1,'architecture/direct-network'], ['a.css',1,'viewer/raw-space'], ['a.ts',1,'architecture/no-effect'],
  ]);
});

test('깨진 CSS와 빈 입력은 검사를 못 한 것으로 처리한다', async t => {
  await assert.rejects(checkViewer(tree(t, {'src/clients/viewer/static/a.css': '.a { padding: 12px'})), /npm ci/);
  await assert.rejects(checkViewer(tree(t, {'other/a.css':''})), /가 없다/);
});

test('준비 서버가 내주지 않는 추가 청크는 실패다', async () => {
  const {checkChunkNames} = await import(resolve('src/clients/viewer/chunk-names.mjs'));
  const valid = ['js/viewer.js','js/preparation-start.js','js/preparation-scene.js','js/react.js','js/strings.js','js/messages.js','js/motion.js'];
  checkChunkNames(valid, ['motion']);
  assert.throws(() => checkChunkNames([...valid, 'js/shared.js'], ['motion']), /js\/shared\.js/);
  checkChunkNames([...valid, 'modules.css', 'preparation.css'], ['motion']);
  assert.throws(() => checkChunkNames([...valid, 'shared.css'], ['motion']), /shared\.css/);
});
