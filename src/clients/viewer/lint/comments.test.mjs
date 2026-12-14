import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { staleComments } from './comments.mjs';

const lines = (text, file = 'a.ts') => staleComments(text, file).map(f => f.line);

test('고친 스크립트 파일의 주석은 모양과 상관없이 모두 짚는다', () => {
  const text = [
    '// 한 줄 이유',
    'const a = 1; // 줄 끝',
    '/** 역할 한 줄 */',
    'export function f() {',
    '  /*',
    '   * 여러 줄',
    '   */',
    '  return a;',
    '}',
    '/* 앞 */ const b = 2;',
  ].join('\n');
  assert.deepEqual(lines(text), [1, 2, 3, 5, 10]);
});

test('TSX · MJS 도 같은 규칙으로 읽는다', () => {
  assert.deepEqual(lines('export const A = () => (\n  <div>{/* 칸 */}</div>\n);\n', 'a.tsx'), [2]);
  assert.deepEqual(lines('// 머리\nexport const a = 1;\n', 'a.mjs'), [1]);
});

test('문자열 · 템플릿 · 정규식 안의 주석 모양은 주석이 아니다', () => {
  assert.deepEqual(lines("const a = '// 아님';\nconst b = `/* 아님 */`;\nconst c = /\\/\\/x/;\n"), []);
});

test('도구 지시문은 짚지 않는다', () => {
  const text = [
    '// eslint-disable-next-line no-console -- 결과 줄',
    'console.log(1);',
    '// @ts-expect-error 타입 밖 입력',
    'f(1);',
    '/// <reference types="vite/client" />',
  ].join('\n');
  assert.deepEqual(lines(text), []);
});

test('외부 사실 한 줄은 놓아주고 이어진 외부 블록은 짚는다', () => {
  assert.deepEqual(lines('// 외부: WebKit 은 옛 연결을 닫지 않는다\nf();\n'), []);
  assert.deepEqual(lines('// 외부: 첫 줄\n// 둘째 줄\nf();\n'), [1, 2]);
});

test('생성물 표지가 머리에 있는 파일은 통째로 건너뛴다', () => {
  assert.deepEqual(lines('// 생성물이다. x 를 고치고 y 로 만든다.\n// 속 주석\nexport const a = 1;\n'), []);
});

test('CSS 주석도 짚고 문자열 · 지시문 · 그림 표시는 놓아준다', () => {
  const text = [
    '/* 머리 */',
    '.a { color: var(--on-surface); } /* 끝 */',
    ".b::after { content: '/* 아님 */'; }",
    '/* stylelint-disable-next-line color-no-hex -- 데이터 */',
    '.c { color: #000; }',
    '/* 그림 시작 */',
    '.d { fill: var(--art-1); }',
    '/* 그림 끝 */',
    '/*',
    '  여러 줄',
    '*/',
  ].join('\n');
  assert.deepEqual(lines(text, 'a.css'), [1, 2, 9]);
});

test('명령줄은 뿌리 기준 경로를 받아 위반을 JSON 으로 낸다', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'viewer-comments-'));
  fs.mkdirSync(path.join(root, 'src/clients/viewer/src'), { recursive: true });
  fs.writeFileSync(path.join(root, 'src/clients/viewer/src/a.ts'), 'const a = 1; // 끝\n');
  const runner = path.join(path.dirname(fileURLToPath(import.meta.url)), 'comments.mjs');
  const result = spawnSync(process.execPath, [runner, root, 'src/clients/viewer/src/a.ts'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout).map(f => [f.path, f.line, f.rule]), [['src/clients/viewer/src/a.ts', 1, 'comment/stale']]);
});
