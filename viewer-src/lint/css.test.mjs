import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import stylelint from 'stylelint';
import { stylelintConfig } from '../stylelint.config.mjs';
import { styleFinding } from './run.mjs';

const EMPTY = fs.mkdtempSync(path.join(os.tmpdir(), 'viewer-lint-'));

async function findings(code, { dir = EMPTY, codeFilename } = {}) {
  const { results } = await stylelint.lint({ code, codeFilename, config: stylelintConfig(dir), configBasedir: dir });
  return results[0].warnings.map(w => styleFinding(w) ?? assert.fail(`${w.rule}: ${w.text}`));
}

async function css(code, options) {
  return (await findings(code, options)).map(([, rule]) => rule).sort();
}

const decl = body => css(`.a { ${body} }`);

async function expectEach(bodies, expected) {
  for (const body of bodies) assert.deepEqual(await decl(body), expected, body);
}

describe('색', () => {
  test('날색', async () => {
    for (const bad of ['color: #fff', 'background: #1f232880', 'border: 1px solid red', 'color: rgb(0 0 0 / .5)',
      'background: linear-gradient(white, var(--surface))', 'fill: hsl(0 0% 0%)',
      'background: color-mix(in srgb, var(--pick) 50%, transparent)', 'box-shadow: var(--x, 0 0 0 1px #000)']) {
      assert.ok((await decl(bad)).includes('viewer/raw-color'), bad);
    }
  });

  test('토큰 · 투명 · 현재색은 둔다', () => expectEach(['color: var(--on-surface)', 'background: transparent', 'fill: currentColor',
    'border-color: inherit', 'mask: url(#fade)', 'background: linear-gradient(var(--error-container) 0 0), var(--surface)',
    'white-space: nowrap', 'animation-name: wait'], []));

  test('그림 블록 안에서도 색은 본다', async () => {
    assert.deepEqual(await css('/* 그림 시작 — 시험 */\n.a { color: #fff; background: var(--art-bg); }\n/* 그림 끝 */'), ['viewer/raw-color']);
  });
});

describe('글자', () => {
  test('글자 날값', async () => {
    for (const bad of ['font: 600 14px/1.5 sans-serif', 'font-size: 13px', 'font-weight: 700', 'font-weight: bold',
      'line-height: 18px', 'line-height: 1.45', 'letter-spacing: .01em', 'font-family: Menlo, monospace']) {
      assert.deepEqual(await decl(bad), ['viewer/raw-type'], bad);
    }
  });

  test('역할 한 줄과 굵기 토큰은 둔다', () => expectEach(['font: var(--type-body-medium)', 'font: inherit', 'font-weight: var(--weight-semibold)',
    'font-family: var(--font-mono)', 'line-height: 0', 'letter-spacing: normal', 'font-variant-numeric: tabular-nums'], []));
});

describe('모서리', () => {
  test('모서리 날값', () => expectEach(['border-radius: 6.3px', 'border-top-left-radius: 2px', 'border-radius: 50%', 'border-radius: 0 0 4px 4px',
    'border-radius: calc(var(--corner-small) * 3)'], ['viewer/raw-corner']));

  test('모서리 토큰은 둔다', () => expectEach(['border-radius: var(--corner-medium)', 'border-radius: 0', 'border-radius: inherit',
    'border-radius: 0 0 var(--corner-large) var(--corner-large)', 'border-radius: var(--board-radius, var(--corner-medium))'], []));
});

describe('그림자', () => {
  test('그림자 날값', () => expectEach(['box-shadow: 0 2px 4px var(--outline)', 'box-shadow: var(--elevation-1), 0 8px 24px -4px var(--scrim)',
    'text-shadow: 0 1px 0 var(--surface)', 'filter: drop-shadow(0 1px 2px var(--scrim))',
    'box-shadow: 0 0 0 calc(1px + 2px) var(--outline)', 'box-shadow: 0 0 0 calc(4px / 2) var(--outline)',
    'box-shadow: 0 0 0 calc(1px / var(--k)) var(--outline)',
    'box-shadow: 0 0 0 calc(2px / var(--spin-s, 1)) var(--live)', 'box-shadow: 0 0 0 calc(2px / var(--z, 1) / var(--k)) var(--live)'],
  ['viewer/raw-shadow']));

  test('단계와 고리는 둔다', () => expectEach(['box-shadow: var(--elevation-2)', 'box-shadow: 0 0 0 2px var(--live), var(--elevation-2)',
    'box-shadow: inset 0 0 0 .5px var(--outline-variant)', 'box-shadow: none', 'filter: var(--elevation-2-filter)',
    'filter: grayscale(.6)', 'box-shadow: var(--board-shadow, none)',
    'box-shadow: 0 0 0 calc(1px / var(--z, 1)) var(--outline-variant)',
    'box-shadow: 0 0 0 calc(2px / var(--z, 1) / var(--spin-s, 1)) var(--live)'], []));
});

describe('모션', () => {
  test('시간 · 이징 날값', () => expectEach(['transition: opacity 200ms', 'animation: spin .9s linear infinite', 'transition-duration: .3s',
    'animation-delay: 40ms', 'transition-timing-function: ease-in-out', 'animation: wait var(--duration-short4) ease infinite',
    'transition: transform var(--duration-short4) cubic-bezier(.2, 0, 0, 1)',
    'animation-delay: calc(80ms + var(--i, 0) * 20ms)', 'transition: opacity var(--fade, 520ms)',
    'animation: sweep calc(var(--duration-long4) * 2) var(--easing-standard) infinite',
    'transition: opacity calc(var(--duration-short1) * 7) var(--easing-standard)'], ['viewer/raw-motion']));

  test('토큰 · 0초 · linear · 계단 배수는 둔다', () => expectEach([
    'transition: opacity var(--duration-short4) var(--easing-standard), visibility 0s linear var(--duration-short4)',
    'transition-delay: 0s', 'animation: spin var(--duration-extra-long3) linear infinite', 'animation: none',
    'animation-delay: calc(var(--motion-stagger) * (4 + var(--i, 0)))',
    'animation: wait var(--duration-extra-long2) var(--easing-standard) infinite alternate'], []));
});

describe('간격', () => {
  test('간격 날값', () => expectEach(['padding: 12px', 'margin: 0 -4px', 'gap: 2px 16px', 'margin-right: .4em', 'padding: calc(var(--x) + 16px)',
    'row-gap: 6px', 'padding-inline: 1rem', 'padding: calc(var(--space-8) * 2)', 'gap: calc(var(--space-4) / 2)'], ['viewer/raw-space']));

  test('단계 · 0 · auto · 비율은 둔다', () => expectEach(['padding: var(--space-8)', 'margin: 0 auto', 'gap: 0', 'margin: calc(var(--space-4) * -1)',
    'padding-left: 50%', 'gap: var(--space-4) var(--space-12)', 'padding: calc(var(--space-8) + var(--space-4))'], []));

  test('배치 치수는 막지 않는다', () => expectEach(['width: 320px', 'top: calc(100% + 8px)', 'height: 28px', 'inset: -60px 0 auto',
    'border: 1.5px solid var(--outline)', 'outline-offset: 3px', 'min-width: 150px', 'transform: translateY(-50%) scale(1.025)',
    'scroll-margin: calc(var(--bar-h) + 56px) 0 16px'], []));
});

describe('토큰', () => {
  test('원시값을 바로 쓰면 실패다', () => expectEach(['color: var(--gray-light-9)', 'background: var(--blue-dark-muted)', 'font-size: var(--size-14)'],
    ['viewer/primitive']));

  test('굵기 · 서체 · 간격 단계는 둔다', async () => {
    assert.deepEqual(await decl('font-weight: var(--weight-medium); font-family: var(--font-sans); gap: var(--space-8)'), []);
  });

  test('그림 토큰은 그림 블록 밖에서 실패다', () => expectEach(['color: var(--art-ink)', 'background: var(--device-body)', 'color: var(--on-avatar)'],
    ['viewer/art-token']));
});

describe('그림 블록', () => {
  test('그림 블록은 색만 본다', async () => {
    const art = '/* 그림 시작 — 시험 */\n.p { border-radius: 21px; transition: opacity 900ms; font-size: calc(var(--w) * .069);'
      + ' margin: -7px; color: var(--art-ink); box-shadow: 0 12px 28px -18px var(--art-shape-shadow); }\n/* 그림 끝 */\n'
      + '.q { border-radius: 21px; }';
    assert.deepEqual(await css(art), ['viewer/raw-corner']);
  });

  test('짝이 안 맞으면 실패다', async () => {
    assert.deepEqual(await css('/* 그림 시작 */ .p { color: var(--art-ink); }'), ['viewer/art-marker', 'viewer/art-token']);
    assert.deepEqual(await css('.p { color: var(--surface); } /* 그림 끝 */'), ['viewer/art-marker']);
    assert.ok((await css('/* 그림 시작 */ /* 그림 시작 */ .p { color: var(--art-ink); } /* 그림 끝 */')).includes('viewer/art-marker'));
  });

  test('그림 토큰이 없는 블록은 실패다', async () => {
    assert.deepEqual(await css('/* 그림 시작 — 크롬을 숨겼다 */\n.bar { padding: 13px; }\n/* 그림 끝 */'), ['viewer/art-marker']);
  });

  test('그림이라는 말로 시작하는 보통 주석은 표시가 아니다', async () => {
    assert.deepEqual(await css('/* 그림이 올 자리 */\n.ph { padding: 16px; }'), ['viewer/raw-space']);
  });
});

describe('지역 변수', () => {
  test('지역 변수는 쓰이는 자리의 규칙으로 본다', async () => {
    assert.deepEqual(await css(':root { --pad: 13px; }\n.a { padding: var(--pad); }'), ['viewer/raw-space']);
    assert.deepEqual(await css(':root { --r: 5px; }\n.a { border-radius: var(--r); }'), ['viewer/raw-corner']);
    assert.deepEqual(await css(':root { --c: #fff; }\n.a { color: var(--c); }'), ['viewer/raw-color']);
    assert.deepEqual(await css('.a { --fade: 300ms; transition: opacity var(--fade); }'), ['viewer/raw-motion']);
  });

  test('배치에만 쓰는 지역 변수는 둔다', async () => {
    assert.deepEqual(await css(':root { --bar-h: 44px; --tabs-h: 0px; }\n.a { height: calc(var(--bar-h) + var(--tabs-h)); }'), []);
    assert.deepEqual(await css('.a { --deco: var(--duration-short4); transition: filter var(--deco) var(--easing-standard); }'), []);
    assert.deepEqual(await css(':root { --w: calc(var(--bar-h) * 2); }\n.a { width: var(--w); }'), []);
    assert.deepEqual(await css(':root { --pad: calc(var(--space-4) * 3); }\n.a { padding: var(--pad); }'), ['viewer/raw-space']);
  });

  test('파일을 넘어 쓰임을 모은다', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'viewer-lint-'));
    fs.writeFileSync(path.join(dir, 'b.css'), '.b { gap: var(--gap); }');
    assert.deepEqual(await css(':root { --gap: 24px; }', { dir }), ['viewer/raw-space']);
  });
});

describe('읽기', () => {
  test('주석 · 문자열 · 미디어 · 키프레임', async () => {
    const text = '/* .x { padding: 12px } */\n.a[data-x="a;b{c}"] { content: "16px; #fff"; }\n'
      + '@media (max-width: 600px) { .b { padding: 0; } }\n@keyframes wait { 50% { opacity: .55; } }';
    assert.deepEqual(await css(text), []);
  });

  test('줄과 증거', async () => {
    assert.deepEqual(await findings('.a {\n  color: var(--on-surface);\n  padding: 0  12px !important;\n}'), [[3, 'viewer/raw-space', '12px']]);
  });

  test('미디어 안의 선언도 본다', async () => {
    assert.deepEqual(await findings('@media (max-width: 600px) {\n.a { gap: 8px; }\n}'), [[2, 'viewer/raw-space', '8px']]);
  });
});

describe('HTML', () => {
  test('인라인 스타일과 style 태그', async () => {
    const html = '<body style="margin:0"><div style="padding: 12px"></div><svg><stop style="stop-color: var(--device-gloss)"/></svg>'
      + '<style>\n.a { color: var(--art-ink); }\n</style></body>';
    assert.deepEqual(await css(html, { codeFilename: 'a.html' }), ['viewer/art-token', 'viewer/raw-space']);
  });
});

describe('예외 주석', () => {
  test('이유를 단 예외는 그 줄만 놓아준다', async () => {
    const code = '.a {\n  /* stylelint-disable-next-line viewer/raw-space -- 데이터 */\n  padding: 3px;\n  margin: 3px;\n}';
    assert.deepEqual(await findings(code), [[4, 'viewer/raw-space', '3px']]);
  });

  test('쓰이지 않거나 이유가 없는 예외는 실패다', async () => {
    assert.deepEqual(await css('.a {\n  /* stylelint-disable-next-line viewer/raw-space -- 데이터 */\n  gap: 0;\n}'), ['viewer/needless-disable']);
    assert.deepEqual(await css('.a {\n  /* stylelint-disable-next-line viewer/raw-space */\n  padding: 3px;\n}'), ['viewer/disable-reason']);
  });
});
