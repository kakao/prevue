import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { directiveProblems } from './eslint-plugin.mjs';
import { scriptFinding, scriptLinter } from './run.mjs';

const eslint = scriptLinter();

async function findings(code, filePath = 'a.ts') {
  const [result] = await eslint.lintText(code, { filePath });
  for (const m of result.messages) if (m.fatal) assert.fail(`${filePath}: ${m.message}`);
  return result.messages.map(scriptFinding);
}

async function js(code, filePath) {
  return (await findings(code, filePath)).map(([, rule]) => rule).sort();
}

async function expectEach(sources, expected) {
  for (const source of sources) assert.deepEqual(await js(source), expected, source);
}

const lines = (found, rules) => found.filter(([, rule]) => !rules || rules.includes(rule)).map(([line, rule]) => [line, rule]);

describe('JSX style', () => {
  test('날값을 모두 잡는다', async () => {
    const cases = [
      ['color: "red"', 'viewer/raw-color'],
      ['fontSize: 13', 'viewer/raw-type'],
      ['borderRadius: 5', 'viewer/raw-corner'],
      ['boxShadow: "0 2px 4px var(--outline)"', 'viewer/raw-shadow'],
      ['transition: "opacity 200ms ease"', 'viewer/raw-motion'],
      ['padding: 9', 'viewer/raw-space'],
      ['color: "var(--gray-light-5)"', 'viewer/primitive'],
      ['color: "var(--art-bg)"', 'viewer/art-token'],
    ];
    const source = cases.map(([body], i) => `const C${i} = () => <div style={{ ${body} }} />;`).join('\n');
    const found = lines(await findings(source, 'seed.tsx'));
    cases.forEach(([, rule], i) => assert.ok(found.some(([l, r]) => l === i + 1 && r === rule), rule));
  });

  test('변수 · 펼침 · 조건도 검사한다', async () => {
    const found = await js('const raw = "red"; const base = {color: raw}; const style = {...base, padding: 9}; const C = () => <div style={true ? style : {fontSize: 13}} />;', 'seed.tsx');
    for (const rule of ['viewer/raw-color', 'viewer/raw-space', 'viewer/raw-type']) assert.ok(found.includes(rule), rule);
  });

  test('역할 토큰과 계산 치수는 둔다', async () => {
    assert.deepEqual(await js('const C = ({width}: {width: number}) => <div style={{color: "var(--on-surface)", font: "var(--type-body-medium)", padding: "var(--space-8)", borderRadius: "var(--corner-medium)", boxShadow: "var(--elevation-1)", transition: "opacity var(--duration-short4) var(--easing-standard)", width}} />;', 'good.tsx'), []);
  });
});

describe('뷰어 구조', () => {
  test('준비 스타일과 사전을 컴포넌트에서 직접 부르면 실패다', async () => {
    assert.deepEqual(await findings("import '../../../static/preparation.css';", 'src/pages/preparation/PreparationScene.tsx'),
      [[1, 'viewer/preparation-css-import', '../../../static/preparation.css']]);
    assert.deepEqual(await findings("export { phrase } from '../runtime/strings.js';\nconst dict = import('../runtime/strings');", 'src/widgets/dock/ui/Dock.tsx'),
      [[1, 'viewer/strings-import', '../runtime/strings.js'], [2, 'viewer/strings-import', '../runtime/strings']]);
    assert.deepEqual(await findings("import '../../../static/preparation.css';\nimport { phrase } from '../runtime/strings';", 'src/app/preparation/scene.tsx'),
      [[1, 'viewer/preparation-css-import', '../../../static/preparation.css'], [2, 'viewer/strings-import', '../runtime/strings']]);
    assert.deepEqual(await findings("import '../static/preparation.css';", 'stories/preparation.tsx'), []);
    assert.deepEqual(await findings("import { phrase } from './runtime/strings';", 'src/app/main.tsx'), []);
  });

  test('스트림과 보드 카드의 src를 JSX에 두면 실패다', async () => {
    const shell = [
      'const C = () => <img src="/stream" id={"shot"} />;',
      'const target = { id: "shot" };',
      'const D = () => <img {...target} {...{src: "/stream"}} />;',
      'const id = "shot"; const source = "src";',
      'const E = () => <img {...{ id, [source]: url }} />;',
      'const Good = ({src}) => <img id="shot" {...{[src]: url}} />;',
    ].join('\n');
    assert.deepEqual(lines(await findings(shell, 'src/components/WorkspaceShell.tsx'), ['viewer/image-src']),
      [[1, 'viewer/image-src'], [3, 'viewer/image-src'], [5, 'viewer/image-src']]);
    const board = [
      'const Card = () => <div className="cstage"><img ref={img} src={url} /></div>;',
      'const image = { src: url };',
      'const Next = () => <img ref={img} {...{ ...image }} />;',
      'const Good = () => <img ref={img} />;',
    ].join('\n');
    assert.deepEqual(await findings(board, 'src/widgets/preview-board/ui/PreviewCard.tsx'),
      [[1, 'viewer/image-src', '보드 카드 img'], [3, 'viewer/image-src', '보드 카드 img']]);
    assert.deepEqual(await findings('const Card = () => <img {...{src: url}} />;', 'src/components/Gallery.tsx'), []);
  });

  test('장면은 입구로만 부른다', async () => {
    const scene = async (code, filePath) => lines(await findings(code, filePath), ['viewer/scene-import']);
    assert.deepEqual(await scene("import { x } from '../scene/dock';\nimport { createResizeScene } from '../runtime/resize-scene';\n", 'src/app/workspace/a.ts'), [[1, 'viewer/scene-import']]);
    assert.deepEqual(await scene("const m = await import('../scene/state');\nexport { y } from \"../scene/types\";\n", 'src/app/workspace/b.tsx'), [[1, 'viewer/scene-import'], [2, 'viewer/scene-import']]);
    assert.deepEqual(await scene("import '../src/app/scene/engine';\n", 'stories/c.tsx'), [[1, 'viewer/scene-import']]);
    assert.deepEqual(await scene("import { z } from './scene-x';\n", 'src/app/preparation/entry-scene.ts'), []);
    assert.deepEqual(await scene("import { createState } from '../scene/state';\n", 'src/app/runtime/resize-scene.ts'), []);
    assert.deepEqual(await scene("import { fit } from './engine';\n", 'src/app/scene/dock.ts'), []);
  });
});

describe('JS', () => {
  test('색 리터럴', () => Promise.all(["el.style.background = '#fff';", "Object.assign(el.style, { borderColor: 'red' });",
    "const c = 'rgb(1, 2, 3)';", 'const m = `<rect fill="#000"/>`;', "el.style.cssText = 'color: white; padding: 0';",
    "el.style.setProperty('--arrival-color', 'tomato');", "const body = { tone: '#23262c' };"]
    .map(async source => assert.deepEqual(await js(source), ['viewer/raw-color'], source))));

  test('계산한 색과 토큰 이름은 둔다', () => expectEach(['function f() { return `rgb(${r},${g},${b})`; }',
    'const m = `color-mix(in srgb, var(--device-shade) ${a}%, transparent)`;',
    "Object.assign(s, { borderColor: 'transparent', color: 'var(--on-surface)' });",
    "const palettes = ['blue', 'warm', 'original'];", "host.dataset.palette = 'blue';",
    'const g = `<svg fill="currentColor"><path fill="url(#fade)"/></svg>`;', "find('#fade');"], []));

  test('모션 시간', () => Promise.all(["el.animate(k, { duration: 300, easing: motionToken('--easing-standard') });",
    'el.animate(k, { duration: i === 0 ? 320 : 220 });', 'el.animate(k, 300);', 'el.animate(k, 1e3);', 'el.animate(k, { duration: 1e3 });',
    "el.animate(k, { duration: ms, easing: 'ease-out' });", "el.animate(k, { duration: ms, easing: 'ease-out' || 'ease' });", "el.style.transition = 'opacity 200ms';",
    'el.style.transition = "box-shadow 550ms var(--easing-standard)";', "host.style.setProperty('--fade', '300ms');",
    "const e = 'cubic-bezier(.2, 0, 0, 1)';"]
    .map(async source => assert.deepEqual(await js(source), ['viewer/raw-motion'], source))));

  test('토큰 · 계산 · 타이머는 둔다', () => expectEach([
    "el.animate(k, { duration: motionMs('--duration-short4'), easing: motionToken('--easing-standard') });",
    "el.animate(k, { duration: duration * .8, fill: 'forwards' });", "el.animate(k, { duration, easing: 'linear' });",
    'setTimeout(drop, 800);', "el.style.setProperty('--x', `${Math.round(v)}ms`);",
    'const d = `M1.25 6h9.5M6 1.25c1.4 1.4 2 3 2 4.75s-.6 3.35-2 4.75`;',
    'el.style.transition = `box-shadow var(--duration-long3) var(--easing-standard)`;',
    "// el.style.transition = 'opacity 200ms'\nconst a = 1;", "const t = '2.5초 뒤';"], []));

  test('정규식 리터럴과 템플릿 안의 문자열', async () => {
    assert.deepEqual(await js("const m = /^([\\d.]+)(ms|s)$/.exec(v); const q = '#fff';"), []);
    assert.deepEqual(await js("const x = `a ${cond ? 'b' : `c ${'#fff'}`} d`; el.style.color = '#000';"), ['viewer/raw-color']);
    assert.deepEqual(await js("const r = a / 2; const s = b / 3; el.style.color = 'red';"), ['viewer/raw-color']);
  });
});

describe('HTML', () => {
  test('색 속성', async () => {
    assert.deepEqual(await js('<body style="margin:0"><svg><rect fill="#fff"/><path fill="currentColor"/></svg></body>', 'a.html'), ['viewer/raw-color']);
  });

  test('인라인 스크립트는 JS 규칙으로 본다', async () => {
    assert.deepEqual(lines(await findings('<p>\n<script>\nif (a) document.body.classList.add("x");\nel.style.color = "#fff";\n</script>', 'a.html')),
      [[4, 'viewer/raw-color']]);
  });
});

describe('예외 주석', () => {
  test('이유를 단 예외는 그 줄만 놓아준다', async () => {
    const code = '// eslint-disable-next-line viewer/raw-color -- 마스크 휘도\nconst m = `<stop stop-color="white"/>`;\nconst n = `<stop stop-color="red"/>`;';
    assert.deepEqual(lines(await findings(code)), [[3, 'viewer/raw-color']]);
  });

  test('쓰이지 않거나 이유가 없는 예외는 실패다', async () => {
    assert.deepEqual(await js('// eslint-disable-next-line viewer/raw-color -- 데이터\nconst a = 1;'), ['viewer/needless-disable']);
    assert.deepEqual(await js('/* eslint-disable viewer/raw-color -- 데이터 */\nconst a = 1;\n/* eslint-enable viewer/raw-color */\n/* eslint-enable viewer/raw-color */'),
      ['viewer/needless-disable', 'viewer/needless-disable']);
    const rules = text => directiveProblems(text, 'a.ts').map(p => p.rule);
    assert.deepEqual(rules("// eslint-disable-next-line viewer/raw-color\nel.style.color = 'red';"), ['viewer/disable-reason']);
    assert.deepEqual(rules("// eslint-disable-next-line -- 다 끈다\nel.style.color = 'red';"), ['viewer/disable-reason']);
    assert.deepEqual(rules("// eslint-disable-next-line viewer/raw-color -- 데이터\nel.style.color = 'red';"), []);
  });

  test('주석으로 규칙을 끄거나 바꾸지 못한다', async () => {
    const rules = (text, file = 'a.ts') => directiveProblems(text, file).map(p => p.rule);
    assert.deepEqual(rules('/* eslint viewer/raw-color: "off" */\nel.style.color = "red";'), ['viewer/inline-config']);
    assert.deepEqual(rules('<script>\n/* eslint viewer/raw-color: "off" */\n</script>', 'a.html'), ['viewer/inline-config']);
    assert.deepEqual(rules("/* eslint-disable viewer/disable-reason */\n// eslint-disable-line viewer/raw-color\nconst a = 1;"), ['viewer/disable-reason', 'viewer/disable-reason']);
    assert.deepEqual(rules("const s = '/* eslint viewer/raw-color: off */';"), []);
  });
});
