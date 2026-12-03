import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import tseslint from 'typescript-eslint';

const GENERATED = /^\s*(?:\/\/|\/\*)\s*생성물이다/;
const DIRECTIVE = /^(?:eslint|stylelint-|@ts-|global\s|globals\s|exported\s|\/\s*<reference|[#@]\s*source(?:Mapping)?URL|그림 시작|그림 끝)/;
const EXTERNAL = /^외부:/;
const ADVICE = '고친 파일에 남은 주석 — 지운다. 이유는 이름 · 테스트로 옮긴다. 코드 밖 사실(라이브러리 · 플랫폼)이면 `// 외부:` 한 줄';

function scriptComments(text, file) {
  const { ast } = tseslint.parser.parseForESLint(text, { filePath: file, comment: true, range: true, loc: true });
  return ast.comments.map(c => ({ start: c.loc.start, end: c.loc.end, range: c.range, body: c.value.trim() }));
}

function cssComments(text) {
  const out = [];
  let line = 1;
  let col = 0;
  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === '\\') { i++; col++; } else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '/' && text[i + 1] === '*') {
      const close = text.indexOf('*/', i + 2);
      const end = close < 0 ? text.length : close + 2;
      const body = text.slice(i + 2, close < 0 ? text.length : close);
      const lines = body.split('\n');
      const endLine = line + lines.length - 1;
      const endCol = lines.length > 1 ? lines.at(-1).length + 2 : col + end - i;
      out.push({ start: { line, column: col }, end: { line: endLine, column: endCol }, range: [i, end], body: body.trim() });
      line = endLine;
      col = endCol;
      i = end - 1;
      continue;
    }
    if (c === '\n') { line++; col = 0; } else col++;
  }
  return out;
}

export function flagged(text, file) {
  const firstLine = text.split('\n').find(l => l.trim()) ?? '';
  if (GENERATED.test(firstLine)) return [];
  const comments = (file.endsWith('.css') ? cssComments(text) : scriptComments(text, file)).filter(c => !DIRECTIVE.test(c.body));
  const lines = new Set(comments.flatMap(c => [c.start.line, c.end.line]));
  const external = c => EXTERNAL.test(c.body) && c.start.line === c.end.line && !lines.has(c.start.line + 1) && !lines.has(c.start.line - 1);
  return comments.filter(c => !external(c));
}

export function staleComments(text, file) {
  return flagged(text, file).map(c => ({ line: c.start.line, rule: 'comment/stale', advice: ADVICE }));
}

export function check(root, files) {
  return files.flatMap(file => staleComments(fs.readFileSync(path.join(root, file), 'utf8'), file).map(f => ({ path: file, ...f })));
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try {
    process.stdout.write(JSON.stringify(check(path.resolve(process.argv[2]), process.argv.slice(3))));
  } catch (error) {
    process.stderr.write(`${error.stack}\n`);
    process.exit(2);
  }
}
