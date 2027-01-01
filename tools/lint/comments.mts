import type { Finding } from './findings.mts';

const generated = /^\s*(?:\/\/|\/\*|#)\s*생성물이다/;
const external = /^(?:\/\/|#)\s*외부:/;
const kotlinDirective = /^\/\/\s*(?:noinspection\b|language=|@formatter:)/;
type Comments = Map<number, string>;

function runs(lines: number[]) {
  const groups: number[][] = [];
  for (const line of lines) {
    const last = groups.at(-1);
    if (last && last.at(-1) === line - 1) last.push(line);
    else groups.push([line]);
  }
  return groups;
}

export function kotlinComments(text: string): Comments {
  const stack: ('code' | 'string' | 'raw')[] = ['code'];
  const comments: Comments = new Map();
  let block = 0;
  const lines = text.split('\n');
  for (const [index, line] of lines.entries()) {
    const number = index + 1;
    const record = (offset: number) => {
      if (!comments.has(number)) comments.set(number, line.slice(offset).trim());
    };
    if (block) record(0);
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      const kind = stack.at(-1);
      if (block) {
        if (line.startsWith('/*', i)) { block++; i++; }
        else if (line.startsWith('*/', i)) { block--; i++; }
      } else if (kind === 'code') {
        if (line.startsWith('//', i)) { record(i); break; }
        if (line.startsWith('/*', i)) { record(i); block++; i++; }
        else if (line.startsWith('"""', i)) { stack.push('raw'); i += 2; }
        else if (c === '"') stack.push('string');
        else if (c === "'") {
          while (++i < line.length && line[i] !== "'") if (line[i] === '\\') i++;
        } else if (c === '{' && stack.length > 1) stack.push('code');
        else if (c === '}' && stack.length > 1) stack.pop();
      } else if (line.startsWith('${', i)) { stack.push('code'); i++; }
      else if (kind === 'raw' && line.startsWith('"""', i)) {
        while (line[i+1] === '"') i++;
        stack.pop();
      } else if (kind === 'string') {
        if (c === '\\') i++;
        else if (c === '"') stack.pop();
      }
    }
    if (stack.at(-1) === 'string') stack.pop();
  }
  return comments;
}

export function shellComments(text: string): Comments {
  const result: Comments = new Map();
  const stack = ['code'];
  const pending: { tabs: boolean; delimiter: string }[] = [];
  for (const [index, line] of text.split('\n').entries()) {
    if (pending.length && stack.length === 1) {
      const {tabs, delimiter} = pending[0];
      if ((tabs ? line.replace(/^\t+/, '') : line) === delimiter) pending.shift();
      continue;
    }
    for (let i = 0; i < line.length; i++) {
      const top = stack.at(-1);
      const c = line[i];
      if (top === "'") {
        if (c === "'") stack.pop();
      } else if (c === '\\') i++;
      else if (line.startsWith('$(', i)) { stack.push('code'); i++; }
      else if (top === '"') {
        if (c === '"') stack.pop();
      } else if (c === "'" || c === '"') stack.push(c);
      else if (c === '(' && stack.length > 1) stack.push('code');
      else if (c === ')' && stack.length > 1) stack.pop();
      else if (c === '#' && (!i || /[ \t;|&()`]/.test(line[i-1]))) {
        result.set(index+1, line.slice(i).trim());
        break;
      } else if (c === '<' && line[i-1] !== '<') {
        const match = /^<<(-?)\s*(['"]?)([A-Za-z_]\w*)\2/.exec(line.slice(i));
        if (match) {
          pending.push({tabs: !!match[1], delimiter: match[3]});
          i += match[0].length - 1;
        }
      }
    }
  }
  return result;
}

function shellExempt(line: number, text: string, current: Comments) {
  if (line === 1 && text.startsWith('#!')) return true;
  if (/^#\s*shellcheck\b/.test(text)) return true;
  return external.test(text) && !current.has(line-1) && !current.has(line+1);
}

export function commentFindings(path: string, text: string, changed: Set<number>, previous: string,
  parse: (code: string) => Comments, kind: 'kotlin' | 'kotlin-test' | 'shell' | 'typescript'): Finding[] {
  const current = parse(text);
  const old = Map.groupBy([...parse(previous).values()], value => value);
  const shell = kind === 'shell';
  const out: Finding[] = [];
  const remaining: number[] = [];
  const marker = shell ? '`# 외부:`' : '`// 외부:`';
  for (const [line, value] of current) {
    if (shell && shellExempt(line, value, current)) continue;
    if (changed.has(line) && kind !== 'kotlin-test' && old.get(value)?.pop() === undefined &&
        !(kind === 'kotlin' && external.test(value) && !(current.has(line+1) && changed.has(line+1)))) {
      out.push({path, line, rule: 'comment/new', advice: '새 주석 — 이유는 이름 · 테스트로 옮긴다. 코드 밖 사실(라이브러리 · 플랫폼)이면 ' + marker + ' 한 줄'});
    } else remaining.push(line);
  }
  if (generated.test(text)) return out;
  const stale = kind === 'typescript' ? remaining.map(n => [n]) : runs(remaining);
  for (const group of stale) {
    const line = group[0];
    const value = current.get(line)!;
    if (kind.startsWith('kotlin') && group.length === 1 && (external.test(value) || kotlinDirective.test(value))) continue;
    out.push({path, line, rule: 'comment/stale', advice: '고친 파일에 남은 주석 — 지운다. 이유는 이름 · 테스트로 옮긴다. 코드 밖 사실(라이브러리 · 플랫폼)이면 ' + marker + ' 한 줄'});
  }
  return out;
}
