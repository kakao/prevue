import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { sources } from './files.mjs';

const RUN = path.join(path.dirname(fileURLToPath(import.meta.url)), 'run.mjs');

function tree(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'viewer-lint-'));
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  }
  return root;
}

function run(root, runner = RUN) {
  const result = spawnSync(process.execPath, [runner, root], { encoding: 'utf8' });
  return { code: result.status, findings: result.status === 0 ? JSON.parse(result.stdout) : null, stderr: result.stderr };
}

test('원본만 훑고 번들과 개발 출력은 뺀다', () => {
  const kept = ['src/clients/viewer/a.css', 'src/clients/viewer/a.ts', 'src/clients/viewer/a.tsx', 'src/clients/viewer/static/a.js', 'src/clients/viewer/static/a.html', 'src/clients/viewer/.storybook/head.html'];
  const root = tree(Object.fromEntries([...kept, 'src/clients/viewer/node_modules/a.ts', 'src/clients/viewer/storybook-static/a.js', 'src/clients/viewer/a.d.ts',
    'src/clients/viewer/build.mjs', 'build/plugin/viewer/js/viewer.js', 'build/plugin/viewer/js/resize-scene.js', 'build/plugin/viewer/tokens.css'].map(p => [p, ''])));
  assert.deepEqual(sources(path.join(root, 'src/clients/viewer')).map(f => path.relative(root, f)).sort(), kept.sort());
});

test('심은 위반을 경로 · 줄 · 처방으로 낸다', () => {
  const root = tree({
    'src/clients/viewer/static/a.css': '.a {\n  padding: 12px;\n}\n',
    'src/clients/viewer/src/app/b.tsx': 'export const B = () => <div style={{ color: "#fff" }} />;\n',
    'src/clients/viewer/static/c.css': '.c { gap: var(--gap); }\n',
    'src/clients/viewer/static/d.css': ':root { --gap: 24px; }\n',
  });
  const { code, findings, stderr } = run(root);
  assert.equal(code, 0, stderr);
  assert.deepEqual(findings.map(f => [f.path, f.line, f.rule]), [
    ['src/clients/viewer/src/app/b.tsx', 1, 'viewer/raw-color'],
    ['src/clients/viewer/static/a.css', 2, 'viewer/raw-space'],
    ['src/clients/viewer/static/d.css', 1, 'viewer/raw-space'],
  ]);
  assert.match(findings[1].advice, /^간격 날값 12px — --space-\*\. 새 값이 필요하면 tokens\.css/);
  assert.match(findings[0].advice, /^날색 #fff — /);
});

test('공통 UI의 CSS Modules도 토큰을 검사한다', () => {
  const file = 'src/clients/viewer/src/shared/ui/Spinner.module.css';
  const { code, findings, stderr } = run(tree({ [file]: '.track { stroke: #fff; } .arc { stroke: var(--on-surface); }' }));
  assert.equal(code, 0, stderr);
  assert.deepEqual(findings.map(f => [f.path, f.rule]), [[file, 'viewer/raw-color']]);
});

test('지켜진 원본은 위반이 없다', () => {
  const { code, findings } = run(tree({ 'src/clients/viewer/static/a.css': '.a { padding: var(--space-8); }\n', 'src/clients/viewer/src/app/b.ts': 'export const b = 1;\n' }));
  assert.equal(code, 0);
  assert.deepEqual(findings, []);
});

test('읽지 못하면 위반이 아니라 검사를 못 한 것이다', () => {
  for (const files of [
    { 'src/clients/viewer/static/a.css': '.a { padding: 12px' },
    { 'src/clients/viewer/src/app/b.ts': 'const = ;' },
    { 'src/clients/viewer/README.md': '' },
  ]) {
    const { code, stderr } = run(tree(files));
    assert.equal(code, 2, JSON.stringify(files));
    assert.ok(stderr.trim(), JSON.stringify(files));
  }
  assert.equal(run(tree({ 'other/a.css': '' })).code, 2);
});

test('심링크 경로로 불러도 돈다', () => {
  const link = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'viewer-lint-')), 'lint');
  fs.symlinkSync(path.dirname(RUN), link);
  const { code, findings } = run(tree({ 'src/clients/viewer/static/a.css': '.a { padding: 12px; }\n' }), path.join(link, 'run.mjs'));
  assert.equal(code, 0);
  assert.deepEqual(findings.map(f => f.rule), ['viewer/raw-space']);
});

test('주석으로 끈 규칙도 위반이다', () => {
  const { code, findings } = run(tree({ 'src/clients/viewer/src/app/a.ts': '/* eslint viewer/raw-color: "off" */\nel.style.color = "red";\n' }));
  assert.equal(code, 0);
  assert.deepEqual(findings.map(f => [f.line, f.rule]), [[1, 'viewer/inline-config']]);
});
