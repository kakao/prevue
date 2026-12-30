import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { check, scriptLinter } from './run.mjs';

const eslint = scriptLinter();

async function lint(filePath, code) {
  const [result] = await eslint.lintText(code, { filePath });
  for (const m of result.messages) if (m.fatal) assert.fail(m.message);
  return result.messages;
}

async function fixture(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'viewer-architecture-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [file, text] of Object.entries(files)) {
    const target = path.join(root, 'src/clients/viewer', file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
  }
  return (await check(root)).map(f => [path.basename(f.path), f.line, f.rule]);
}

test('동급 기능을 상위에서 조합하고 하위 공개 API와 자기 내부만 참조한다', async t => {
  assert.deepEqual(await fixture(t, {
    'src/app/start.ts': "import '../pages/workspace'",
    'src/pages/workspace/index.ts': "import '../../features/open'; import '../../features/close/index'",
    'src/features/open/index.ts': "export * from './model/choose'",
    'src/features/open/model/choose.ts': "import '../../../entities/file'; import '../../../shared/lib'",
    'src/features/close/index.ts': '',
    'src/entities/file/index.ts': '',
    'src/shared/lib/index.ts': "import './format'",
    'src/shared/lib/format.ts': '',
  }), []);
});

test('한 파일짜리 슬라이스도 역참조와 동급 참조, 내부 경로 우회, 진입점 누락을 잡는다', async t => {
  assert.deepEqual(await fixture(t, {
    'src/app/start.ts': "import '../features/open/hidden'",
    'src/pages/workspace/index.ts': '',
    'src/features/open/index.ts': "export * from '../close';\nimport('../../pages/workspace')",
    'src/features/open/hidden.ts': '',
    'src/features/close/index.ts': '',
    'src/entities/item/model/data.ts': '',
    'src/shared/lib/format.ts': "import type { Item } from '../../features/open'",
  }), [
    ['start.ts', 1, 'fsd/no-public-api-sidestep'],
    ['item', 1, 'fsd/public-api'],
    ['index.ts', 1, 'fsd/forbidden-imports'],
    ['index.ts', 2, 'fsd/forbidden-imports'],
    ['format.ts', 1, 'fsd/forbidden-imports'],
  ]);
});

test('이전 중인 화면도 하위 공개 진입점을 쓰며 하위가 기존 화면을 다시 부르지 않는다', async t => {
  assert.deepEqual(await fixture(t, {
    'lint/migration.json': '{"src/components/Old.tsx":[]}',
    'src/components/Old.tsx': "import '../features/open';\nimport '../features/open/ui/Button'",
    'src/features/open/index.ts': "export * from './ui/Button'",
    'src/features/open/ui/Button.tsx': "import '../../../components/Old'",
  }), [
    ['Old.tsx', 2, 'fsd/no-public-api-sidestep'],
    ['Button.tsx', 1, 'fsd/forbidden-imports'],
  ]);
});

test('별칭, 네임스페이스, 구조 분해, 재노출과 감싼 훅도 막는다', async () => {
  for (const code of [
    "import { useEffect as run } from 'react'; run(fn)",
    "import * as R from 'react'; R.useLayoutEffect(fn)",
    "import React from 'react'; React['useEffect'](fn)",
    "import R from 'react'; const {useLayoutEffect: run} = R; run(fn)",
    "import * as React from 'react'; const name = 'useLayout' + 'Effect'; React[name](fn)",
    "export { useEffect as run } from 'react'",
    "import { useEffect } from 'react'; const useOnMount = fn => useEffect(fn, [])",
    "import { useEffect } from 'react'; const effect = useEffect; effect(fn)",
    "import R from 'react'; Reflect.get(R, 'useEffect')(fn)",
    "import R from 'react'; let run; ({useEffect: run} = R); run(fn)",
    "const R = await import('react'); R.useEffect(fn)",
    'useLayoutEffect(fn)',
  ]) {
    const messages = await lint('stories/Demo.stories.tsx', code);
    assert.deepEqual(messages.map(m => m.ruleId), ['architecture/no-effect'], code);
  }
});

test('주석으로 끈 훅과 다른 확장자의 스토리도 검사한다', async t => {
  assert.deepEqual(await fixture(t, {
    'stories/a.mjs': '// eslint-disable-next-line architecture/no-effect -- 임시\nuseEffect(fn)',
    'stories/b.jsx': 'React.useLayoutEffect(fn)',
    'stories/assets/c.ts': 'React.useEffect(fn)',
  }), [['a.mjs', 2, 'architecture/no-effect'], ['c.ts', 1, 'architecture/no-effect'], ['b.jsx', 1, 'architecture/no-effect']]);
});

test('콜백 ref, 외부 구독, 통신 모듈과 순수 계산은 허용한다', async () => {
  assert.deepEqual(await lint('src/widgets/a/ui/Panel.tsx',
    "import { useSyncExternalStore } from 'react'; const A = () => <div ref={node => bind(node)}>{useSyncExternalStore(sub, read)}</div>"), []);
  assert.deepEqual(await lint('src/features/open/ui.ts', "const settings = { useEffect: true }; settings.useEffect"), []);
  assert.deepEqual(await lint('src/runtime/api.ts', 'new EventSource(viewerGet.events)'), []);
  assert.deepEqual(await lint('src/entities/a/model/size.ts', 'const size = (window: number) => window * 2'), []);
});

test('UI는 통신 API를 직접 호출하지 않는다', async () => {
  const code = "import { post as send } from '../api'; send(url)";
  for (const file of ['src/features/open/ui.ts', 'src/features/open/ui/action.ts']) {
    assert.deepEqual((await lint(file, code)).map(m => m.ruleId), ['architecture/ui-network']);
  }
});

test('뷰어 전체에서 브라우저 전송과 저수준 요청 우회를 막는다', async () => {
  for (const code of [
    'globalThis.navigator.sendBeacon(url)', "fetch('/')", 'new EventSource(url)', 'new window.WebSocket(url)', 'new XMLHttpRequest()',
    'const browser = window; new browser.EventSource(url)', 'const {fetch: send} = globalThis; send(url)',
    "import { preparationStatus } from '../runtime/access'; preparationStatus(url)",
    "import { request as send } from '../runtime/access'; send(url)",
    "import * as http from '../runtime/access.js'", "export { signed } from '../runtime/access'",
    "export * from '../runtime/access'", "import('../runtime/access')", "require('../runtime/access')",
  ]) {
    for (const file of ['src/app/start.ts', 'src/workspace/focus.ts', 'src/components/Panel.tsx']) {
      assert.ok((await lint(file, code)).some(m => m.ruleId === 'architecture/direct-network'), code);
    }
  }
});

test('전송과 그림 요청, 번역 파일 읽기만 역할별로 허용한다', async () => {
  assert.deepEqual(await lint('src/runtime/access.ts', 'fetch(url)'), []);
  assert.deepEqual(await lint('src/preparation/entry-start.ts', "import {preparationStatus} from '../runtime/access'"), []);
  assert.deepEqual(await lint('src/runtime/pictures.ts', "import {request} from './access'; request(path)"), []);
  assert.deepEqual(await lint('src/app/start.ts', "import {post} from '../runtime/api'; post(url)"), []);
  assert.deepEqual(await lint('src/runtime/strings.ts', 'fetch(new URL(`../strings/${language}.json`, here))'), []);
  for (const file of ['src/runtime/strings.ts', 'src/runtime/pictures.ts', 'src/runtime/api.ts', 'src/shared/api/live.ts']) {
    assert.deepEqual((await lint(file, "fetch('/status')")).map(m => m.ruleId), ['architecture/direct-network']);
  }
});

test('배포하는 HTML과 정적 스크립트도 통신 경계를 지킨다', async t => {
  assert.deepEqual(await fixture(t, {
    'src/app/start.ts': '',
    'static/index.html': '<script>fetch("/status")</script>',
    'static/prepare.html': '<script>new EventSource("/events")</script>',
    'static/extra.js': 'window.fetch(url)',
    'assets/extra.mjs': 'new XMLHttpRequest()',
    'assets/tokens.css': '.source { padding: 10px }',
  }), ['extra.mjs', 'extra.js', 'index.html', 'prepare.html'].map(file => [file, 1, 'architecture/direct-network']));
});

test('전송 모듈도 저수준 요청을 그대로 내보낼 수 없다', async () => {
  const code = "import { request as send } from './access'; export {send}";
  assert.deepEqual((await lint('src/runtime/api.ts', code)).map(m => m.ruleId), ['architecture/direct-network']);
});

test('순수 로직은 DOM과 React를 타입으로도 읽지 않는다', async () => {
  for (const code of [
    "new CustomEvent('change')", 'const platform = globalThis; platform.document.title',
    'document.body', 'window.innerWidth', 'globalThis.document', 'new ResizeObserver(fn)',
    "import type { ReactNode } from 'react'", "type A = import('react').ReactNode",
    "export * from 'react-dom/client'", 'type A = HTMLDivElement', 'const a = <div />',
  ]) {
    assert.deepEqual((await lint('src/entities/file/model/logic.tsx', code)).map(m => m.ruleId), ['architecture/pure-logic'], code);
  }
});

test('기존 호출 하나만 허용하며 같은 파일에서 복제하거나 교체할 수 없다', async t => {
  const name = 'src/old.ts';
  const hook = "import {useEffect} from 'react';\nuseEffect(fn)";
  const [message] = await lint(name, hook);
  const baseline = { 'lint/migration.json': JSON.stringify({ [name]: [message.ruleId + ' ' + message.message] }) };
  assert.deepEqual(await fixture(t, { ...baseline, [name]: '\n' + hook }), []);
  assert.deepEqual(await fixture(t, { ...baseline, [name]: hook + ';\nuseEffect(fn)' }), [['old.ts', 3, 'architecture/no-effect']]);
  assert.deepEqual(await fixture(t, { ...baseline, [name]: hook.replace('fn', 'next'), 'src/new.ts': '' }), [
    ['migration.json', 1, 'fsd/unused-exception'], ['new.ts', 1, 'fsd/layer'], ['old.ts', 2, 'architecture/no-effect'],
  ]);
});

test('슬라이스의 index.ts만 공개하며 shared와 app에는 슬라이스를 강제하지 않는다', async t => {
  assert.deepEqual(await fixture(t, {
    'src/app/main.ts': "import '../shared/api/request'; import '../features/a';\nimport '../features/a/index.internal.js'",
    'src/shared/api/request.ts': '',
    'src/features/a/index.ts': '',
    'src/features/a/index.internal.js': '',
    'src/features/a/model.ts': "import '../b'",
    'src/features/a/model/read.mts': "import '../../b'",
    'src/features/b/index.ts': '',
    'src/entities/card/index.ts': '',
    'src/entities/card/load.cts': "import '../../features/a'",
  }), [
    ['main.ts', 2, 'fsd/no-public-api-sidestep'],
    ['load.cts', 1, 'fsd/forbidden-imports'],
    ['model.ts', 1, 'fsd/forbidden-imports'],
    ['read.mts', 1, 'fsd/forbidden-imports'],
  ]);
});

test('예외 파일이 없어도 레이어를 강제하고 예외로 토큰 검사를 끌 수 없다', async t => {
  assert.deepEqual(await fixture(t, { 'src/new.ts': '' }), [['new.ts', 1, 'fsd/layer']]);
  assert.deepEqual(await fixture(t, {
    'src/bad.css': '.a { padding: 12px }',
    'lint/migration.json': '{"src/bad.css":["viewer/raw-space 12px"]}',
  }), [['migration.json', 1, 'fsd/unused-exception'], ['bad.css', 1, 'viewer/raw-space']]);
});
