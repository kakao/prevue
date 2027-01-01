import { readFileSync } from 'node:fs';
import { configPath, kotlinFiles, seeds } from './sources.mts';
import type { Finding, ReportEntry } from './findings.mts';

export const layerPattern = /^(?:ForbiddenImport|ForbiddenMethodCall)\/(.+)$/;
type Marker = Pick<ReportEntry, 'path' | 'line' | 'source'>;

export function seedExpectations() {
  const out: Marker[] = [];
  for (const path of kotlinFiles([seeds])) {
    const lines = readFileSync(path, 'utf8').split('\n');
    lines.forEach((text, i) => {
      const match = /\/\/\s*잡는다\s+(.+?)\s*$/.exec(text);
      if (match) for (const source of match[1].split(/\s+/)) out.push({path, line: i+1, source});
    });
  }
  return out;
}

export function checkNoStraySeeds(found: Finding[]) {
  const stray = new Set(found.map(f => f.path).filter(p => p.startsWith(seeds + '/')));
  if (stray.size) throw Error(`심은 위반(${seeds})이 본 detekt 태스크에 실렸다 — 전용 태스크에서만 돈다: ${[...stray].join(', ')}`);
}

export function layerBranches(config: string) {
  return [...config.matchAll(/^\s+((?:ForbiddenImport|ForbiddenMethodCall)\/\S+):/gm)].map(m => m[1]);
}

export function checkSeeds(expected: Marker[], seeded: Marker[], branches: string[]) {
  const missing = branches.filter(rule => !expected.some(f => f.source === rule));
  if (missing.length) throw Error(`심은 위반이 없는 규칙 — ${seeds}에 // 잡는다 <규칙 이름/갈래> 줄을 함께 둔다: ${missing.join(', ')}`);
  if (expected.length && !seeded.length) throw Error(`심은 위반(${seeds})이 detekt 에 하나도 실리지 않았다 — 전용 태스크의 소스를 확인한다`);
  const diff = new Map<string, number>();
  function add({path, line, source}: Marker, count: number) {
    const key = `${path}:${line}  ${source}`;
    diff.set(key, (diff.get(key) ?? 0) + count);
  }
  for (const f of expected) add(f, 1);
  for (const f of seeded) add(f, -1);
  const errors = [...diff].flatMap(([key, delta]) =>
    Array<string>(Math.abs(delta)).fill((delta > 0 ? '못 잡았다  ' : '더 잡았다  ') + key));
  if (errors.length) throw Error(`detekt가 심은 위반(${seeds})과 어긋난다 — 통과가 아무것도 말하지 않는다\n${errors.join('\n')}`);
}

export function pathGlobs(config: string) {
  const out: {line: number; glob?: string}[] = [];
  let open = false;
  config.split('\n').forEach((text, i) => {
    const head = /^\s*(?:includes|excludes):\s*(.*)/.exec(text);
    if (head && !head[1].startsWith('[')) {
      out.push({line: i+1});
      return;
    }
    if (head) open = true;
    if (open) {
      for (const match of text.matchAll(/['"]([^'"]*)['"]/g)) out.push({line: i+1, glob: match[1]});
      open = !text.includes(']');
    }
  });
  return out;
}

export function globRegex(pattern: string) {
  const parts: Record<string, string> = { '**/': '(?:.*/)?', '**': '.*', '*': '[^/]*' };
  const code = pattern.split(/(\*\*\/|\*\*|\*)/).map(p => parts[p] ?? p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp('^' + code.join('') + '$');
}

export function emptyIncludes(config: string, sources: string[], tests: string[] = []): Finding[] {
  const findings: Finding[] = [];
  for (const {glob, line} of pathGlobs(config)) {
    let advice: string;
    if (glob === undefined) advice = '`[...]` 목록으로 쓴다 — 이 검사가 다른 모양을 못 읽는다';
    else if (!glob.startsWith('**/') || /[{?\[]/.test(glob)) advice = '`**/` 로 시작하고 `{ ? [` 없이 쓴다 — 이 검사가 detekt 와 같은 뜻으로 읽게';
    else {
      const pattern = globRegex(glob);
      const files = /\/src\/(?:test|integrationTest)\/|\/fake\/src\/main\//.test(glob) ? tests : sources;
      if (files.some(file => pattern.test(file))) continue;
      advice = '`' + glob + '` 가 본체 파일을 하나도 못 고른다 — 폴더를 옮겼으면 glob 을 고친다';
    }
    findings.push({path: configPath, line, rule: 'layer/empty-includes', advice});
  }
  return findings;
}
