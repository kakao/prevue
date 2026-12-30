import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import stylelint from 'stylelint';
import { ESLint } from 'eslint';
import { stylelintConfig } from '../stylelint.config.mjs';
import { fsdFindings } from './fsd.mjs';
import { migrationFindings } from './migration.mjs';
import { sources } from './files.mjs';
import { directiveProblems } from './eslint-plugin.mjs';

const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const NEW_VALUE = '새 값이 필요하면 tokens.css 와 Storybook 재료/Tokens(src/clients/viewer/stories/Tokens.stories.tsx)를 같은 PR 에서 고친다. 색 역할이면 tests/viewer/contrast-pairs.json 도';
const ADVICE = {
  'architecture/no-effect': ['Effect 사용', '렌더 중 계산하거나 이벤트, 콜백 ref, useSyncExternalStore 로 처리한다'],
  'architecture/direct-network': ['뷰어의 직접 통신', '서버 요청과 스트림은 runtime/api와 runtime/pictures를 거친다'],
  'architecture/ui-network': ['UI 직접 통신', '통신은 api 에 두고 화면에는 값과 동작을 넘긴다'],
  'architecture/pure-logic': ['순수 로직의 외부 의존', 'DOM 과 React 에서 읽은 값만 넘긴다'],
  'fsd/forbidden-imports': ['의존 방향 위반', '하위 레이어만 참조하고 동급 기능은 상위에서 조합한다'],
  'fsd/no-public-api-sidestep': ['공개 진입점 우회', '다른 슬라이스에는 index.ts 로 접근한다'],
  'viewer/raw-color': ['날색', '역할 이름(--surface · --on-surface · --outline · --pick …)을 쓴다'],
  'viewer/raw-type': ['글자 날값', 'font: var(--type-*) 한 줄로 쓴다. 굵기만 바꿀 때는 --weight-*'],
  'viewer/raw-corner': ['모서리 날값', '--corner-small · medium · large · full'],
  'viewer/raw-shadow': ['그림자 날값', '--elevation-1~4. 테두리처럼 두르는 고리는 0 0 0 <두께> <색 토큰>'],
  'viewer/raw-motion': ['시간 · 이징 날값', '--duration-* · --easing-*, 계단 지연은 --motion-stagger 의 배수. JS 는 motionMs · motionToken 으로 읽는다'],
  'viewer/raw-space': ['간격 날값', '--space-*'],
  'viewer/primitive': ['원시값', '역할 이름을 쓴다. 색 원시값은 라이트 · 다크 한쪽 값이다'],
  'viewer/scene-import': ['src/scene 직접 import', 'src/runtime/resize-scene 입구로만 부른다 — 직접 부르면 viewer.js 에 장면이 한 벌 더 든다'],
  'viewer/preparation-css-import': ['준비 스타일 직접 import', '준비 서버가 preparation.css 를 제공하고 두 HTML 이 링크한다'],
  'viewer/strings-import': ['컴포넌트의 사전 직접 import', 'MessagesContext 의 사전을 쓴다 — Storybook 과 SSR 도 자기 사전을 넘긴다'],
  'viewer/image-src': ['JSX의 이미지 src', '#shot 은 작업 공간에서 갱신하고, 보드 카드 그림은 swapImage 로 교체한다'],
  'viewer/art-token': ['크롬의 그림 토큰', '크롬은 역할 이름만 쓴다. 그림이면 /* 그림 시작 … */ ~ /* 그림 끝 */ 안에 둔다'],
  'viewer/needless-disable': ['쓰이지 않는 예외 주석', '가리키는 위반이 없다 — 지운다'],
  'viewer/disable-reason': ['이유 없는 예외 주석', '규칙 이름과 -- 뒤에 이유를 적는다'],
  'viewer/inline-config': ['인라인 ESLint 설정', '규칙을 주석으로 끄거나 바꾸지 않는다 — 그 줄에 eslint-disable-next-line <규칙> -- <이유>'],
};
const STOCK = {
  'color-no-hex': 'viewer/raw-color',
  'color-named': 'viewer/raw-color',
  'function-disallowed-list': 'viewer/raw-color',
  'declaration-property-value-disallowed-list': 'viewer/primitive',
  '--report-needless-disables': 'viewer/needless-disable',
  '--report-descriptionless-disables': 'viewer/disable-reason',
};

export class Unrunnable extends Error {}

export function advice(rule, evidence) {
  if (!(rule in ADVICE)) return evidence;
  const [label, fix] = ADVICE[rule];
  return `${label} ${evidence} — ${fix}${rule.startsWith('viewer/raw-') ? '. ' + NEW_VALUE : ''}`;
}

function stockEvidence(rule, text) {
  const quoted = /"([^"]*)"/.exec(text)?.[1] ?? text;
  if (rule === 'function-disallowed-list') return quoted + '(…)';
  if (rule === 'declaration-property-value-disallowed-list') return /--[\w-]+/.exec(quoted)?.[0] ?? quoted;
  if (rule.startsWith('--')) return text;
  return quoted;
}

export function styleFinding(warning) {
  const text = warning.text.replace(/ \([\w/-]+\)$/, '');
  if (warning.rule.startsWith('viewer/')) return [warning.line, warning.rule, text];
  if (warning.rule in STOCK) return [warning.line, STOCK[warning.rule], stockEvidence(warning.rule, text)];
  return null;
}

async function styleFindings(dir, files) {
  if (!files.length) return [];
  const { results } = await stylelint.lint({ files, config: stylelintConfig(dir), configBasedir: dir, cwd: dir });
  const out = [];
  for (const result of results) {
    const problems = [...(result.invalidOptionWarnings ?? []), ...(result.parseErrors ?? [])].map(w => w.text);
    for (const warning of result.warnings) {
      const finding = styleFinding(warning);
      if (finding) out.push([result.source, ...finding]);
      else problems.push(`${warning.rule}: ${warning.text}`);
    }
    if (problems.length) throw new Unrunnable(`Stylelint 가 ${result.source} 를 읽지 못했다 — ${problems.join(' / ')}`);
  }
  return out;
}

const UNUSED_DIRECTIVE = /^Unused eslint-(?:disable|enable) directive/;

export function scriptFinding(message) {
  if (message.ruleId === null && !UNUSED_DIRECTIVE.test(message.message)) return null;
  return [message.line, message.ruleId ?? 'viewer/needless-disable', message.message];
}

export function directiveFindings(file) {
  return directiveProblems(fs.readFileSync(file, 'utf8'), file).map(p => [file, p.line, p.rule, p.evidence]);
}

export function scriptLinter(dir = HERE) {
  return new ESLint({ cwd: dir, overrideConfigFile: path.join(HERE, 'eslint.config.mjs'), errorOnUnmatchedPattern: true });
}

async function scriptFindings(dir, files) {
  if (!files.length) return [];
  const eslint = scriptLinter(dir);
  const out = [];
  for (const result of await eslint.lintFiles(files)) {
    const suppressed = result.suppressedMessages.filter(m => m.ruleId?.startsWith('architecture/'));
    for (const message of [...result.messages, ...suppressed]) {
      const finding = !message.fatal && scriptFinding(message);
      if (!finding) throw new Unrunnable(`ESLint 가 ${result.filePath} 를 읽지 못했다 — ${message.line}행 ${message.message}`);
      out.push([result.filePath, ...finding]);
    }
    out.push(...directiveFindings(result.filePath));
  }
  return out;
}

export async function check(root) {
  const dir = path.join(root, 'src/clients/viewer');
  if (!fs.existsSync(dir)) throw new Unrunnable(`${dir} 가 없다`);
  const files = sources(dir);
  if (!files.length) throw new Unrunnable(`${dir} 에 검사할 파일이 없다`);
  const found = [
    ...await fsdFindings(dir),
    ...await styleFindings(dir, files.filter(f => /\.(css|html)$/.test(f))),
    ...await scriptFindings(dir, files.filter(f => !f.endsWith('.css'))),
  ];
  return migrationFindings(dir, files, found)
    .map(([file, line, rule, evidence]) => ({ path: path.relative(root, file).split(path.sep).join('/'), line, rule, advice: advice(rule, evidence) }))
    .sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line || a.rule.localeCompare(b.rule));
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try {
    process.stdout.write(JSON.stringify(await check(path.resolve(process.argv[2] ?? path.dirname(HERE)))));
  } catch (error) {
    process.stderr.write(`${error instanceof Unrunnable ? error.message : error.stack}\n`);
    process.exit(2);
  }
}
