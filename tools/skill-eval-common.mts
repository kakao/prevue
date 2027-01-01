import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { buildSync } from 'esbuild';
import { parse } from 'yaml';
import { json, type Data, type Event } from './skill-eval-format.mts';
import { table, type Detail } from './skill-eval-usage.mts';

export const root = resolve(import.meta.dirname, '..');
export const casesDir = join(root, 'tests/evals/cases');
export const noShell = join(root, 'tests/evals/no-shell.md');
export const callsLog = '.prevue-calls.log';
export const schema = {
  type: 'object',
  additionalProperties: false,
  required: ['pass', 'reason'],
  properties: { pass: { type: 'boolean' }, reason: { type: 'string' } },
};
export type Grader = Data & { name: string; body: string; type: string };
export type Case = { name: string; dir: string; head: Data; prompt: string; graders: Grader[] };
export type Trace = {
  events: Event[];
  last_message: string;
  usage: Record<string, number>;
  errors: string[];
  prevue_log?: string;
  workspace?: string;
  detail?: Detail;
  rc?: number;
  seconds?: number;
};
export type Grade = { grader: string; pass: boolean; why: string; harness?: boolean; retried?: string };
export type Run = {
  case: string;
  run: number;
  grades: Grade[];
  trace: Trace;
  pass: boolean;
  harness: boolean;
  retried?: string;
};
export const read = (path: string) => readFileSync(path, 'utf8');
export const load = (path: string) => JSON.parse(read(path));
export function save(path: string, data: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(data, null, 2));
}
function png(path: string, w: number, h: number) {
  function chunk(kind: string, bytes: Buffer) {
    const data = Buffer.concat([Buffer.alloc(4), Buffer.from(kind), bytes, Buffer.alloc(4)]);
    data.writeUInt32BE(bytes.length);
    data.writeUInt32BE(crc32(data.subarray(4, -4)), data.length - 4);
    return data;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(w);
  header.writeUInt32BE(h, 4);
  header[8] = 8;
  header[9] = 2;
  const pixels = Buffer.alloc((w * 3 + 1) * h, 0xee);
  for (let i = 0; i < pixels.length; i += w * 3 + 1) pixels[i] = 0;
  writeFileSync(
    path,
    Buffer.concat([
      Buffer.from('89504e470d0a1a0a', 'hex'),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(pixels)),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  );
}
function fixtures(dir: string) {
  mkdirSync(dir, { recursive: true });
  png(join(dir, 'card.png'), 412, 915);
  const width = Number(process.env.PREVUE_EVAL_THUMB || 480);
  if (!Number.isSafeInteger(width) || width < 1) throw Error('PREVUE_EVAL_THUMB');
  for (const [device, [w, h]] of Object.entries({ phone: [1080, 2400], tablet: [2560, 1600] })) {
    png(join(dir, device + '.png'), w, h);
    png(join(dir, device + '.thumb.png'), width, Math.max(1, Math.round((width * h) / w)));
  }
}
export function bake(source: string, plugin: string, manifest: string) {
  const runtime = join(plugin, 'runtime');
  mkdirSync(join(plugin, 'bin'), { recursive: true });
  copyFileSync(join(root, 'src/mcp/bin/prevue-mcp'), join(plugin, 'bin/prevue-mcp'));
  buildSync({
    absWorkingDir: root,
    entryPoints: { 'mcp/index': 'src/mcp/src/index.ts', 'mcp/worker': 'tests/evals/fake_commands.mts' },
    outdir: runtime,
    bundle: true,
    splitting: true,
    chunkNames: 'shared/[hash]',
    platform: 'node',
    target: 'node24',
    format: 'esm',
  });
  save(join(runtime, 'package.json'), { type: 'module' });
  copyFileSync(join(root, 'src/mcp/bin/node.sh'), join(runtime, 'node.sh'));
  mkdirSync(join(runtime, 'contract'));
  copyFileSync(join(root, 'src/contract/commands.json'), join(runtime, 'contract/commands.json'));
  const generator = join(source, 'tools/gen-agents.sh');
  const sourceHelp = ['src/mcp/help', 'src/clients/mcp/help']
    .map((path) => join(source, path))
    .find((path) => statSync(path, { throwIfNoEntry: false })?.isDirectory());
  if (sourceHelp && statSync(generator, { throwIfNoEntry: false })?.isFile()) {
    execFileSync('sh', [generator, '--product', resolve(plugin, 'skills')]);
    cpSync(sourceHelp, join(runtime, 'help'), { recursive: true });
  } else {
    const product = existsSync(join(source, 'plugin')) ? join(source, 'plugin') : source;
    const { skills } = load(manifest);
    for (const folder of [skills].flat()) {
      if (typeof folder !== 'string' || !/^(\.\/)?skills(\/[\w-]+)*\/?$/.test(folder)) throw Error('잘못된 스킬 경로');
      cpSync(join(product, folder), join(plugin, folder), { recursive: true });
    }
    const help = ['runtime', 'cli', 'bin'].map((k) => join(product, k, 'help')).find((p) => existsSync(p));
    if (!help) throw Error('도움말이 없다: ' + source);
    cpSync(help, join(runtime, 'help'), { recursive: true });
  }
  fixtures(join(plugin, 'fixtures'));
}
function front(text: string): [Data, string] {
  const match = /^---\r?\n(.*?)\r?\n---\r?\n?(.*)$/s.exec(text);
  return match ? [parse(match[1]), match[2].trim()] : [{}, text.trim()];
}
export function caseNames(dirs: string[]) {
  return dirs
    .flatMap((d) =>
      existsSync(d)
        ? readdirSync(d, { withFileTypes: true })
            .filter((e) => e.isDirectory())
            .map((e) => e.name)
        : [],
    )
    .sort();
}
export function loadCase(name: string, dirs: string[]): Case {
  const dir = dirs.map((base) => join(base, name)).find((p) => existsSync(p));
  if (!dir || !/^[\w-]+$/.test(name)) throw Error('케이스가 없다: ' + name);
  const [head, prompt] = front(read(join(dir, 'prompt.md')));
  const gdir = join(dir, 'graders');
  const graders = [
    ...readdirSync(gdir)
      .sort()
      .map((p) => join(gdir, p)),
    noShell,
  ].map((path) => {
    const [g, body] = front(read(path));
    return { ...g, name: basename(path, '.md'), body, type: g.type };
  });
  return { name, dir, head, prompt, graders };
}
export function* batches(cases: Case[]) {
  for (const connected of [true, false]) {
    const group = cases.filter((c) => (c.name !== 'disconnected') === connected);
    if (group.length) yield { connected, group };
  }
}
export function mcpEvent(server: string, tool: string, args: unknown, output: unknown = ''): Event {
  return {
    tool: 'Mcp',
    input: server + '/' + tool + ' ' + json(args || {}),
    output: (typeof output === 'string' ? output : json(output)).slice(0, 4000),
  };
}
export function skillEvents(path: string, agent: string) {
  const matches = path.matchAll(new RegExp('/skills/(?:' + agent + '/)?([\\w-]+)/SKILL\\.md', 'g'));
  return [...matches].map(([, name]) => ({
    tool: 'Skill',
    input: json({ skill: name.startsWith('prevue') ? 'prevue:' + name : name }),
  }));
}
function hits(g: Data, events: Event[]) {
  const pattern = new RegExp(g.input_match || '');
  return events.flatMap((e, i) => (e.tool === g.tool && pattern.test(e.input) ? [i] : []));
}
export function grade(g: Grader, trace: Trace): Grade | undefined {
  const result = (pass: boolean, why: string) => ({ grader: g.name, pass, why });
  for (const key of ['when', 'unless']) {
    const condition = g[key];
    if (
      condition &&
      typeof condition === 'object' &&
      new RegExp(condition.pattern ?? '', 'm').test((trace as Data)[condition.target || 'last_message'] || '') !==
        (key === 'when')
    )
      return result(true, '해당 없음(when/unless)');
  }
  if (g.type === 'llm') return undefined;
  if (g.type === 'tool_used') {
    const n = hits(g, trace.events).length;
    return result(n >= (g.min ?? 1) && n <= (g.max ?? Infinity), n + '회');
  }
  if (g.type === 'tool_order') {
    const before = hits(g.before ?? {}, trace.events),
      after = hits(g.after ?? {}, trace.events);
    return result(
      before[0] < after.at(-1)!,
      'before ' + json(before.slice(0, 3)) + ' · after ' + json(after.slice(0, 3)),
    );
  }
  if (g.type === 'regex') {
    const target = g.target ?? 'last_message';
    let text: string;
    if (typeof target === 'object' && target.path !== callsLog) {
      const file = trace.workspace && join(trace.workspace, target.path);
      if (!file || !statSync(file, { throwIfNoEntry: false })?.isFile())
        return result(false, '모르는 파일 채점 ' + target.path);
      text = read(file);
    } else if (typeof target === 'object' || target === 'prevue_log') text = trace.prevue_log || '';
    else text = target === 'last_message' ? trace.last_message : json(trace.events);
    const n = text.match(new RegExp(g.pattern || '', 'gm'))?.length ?? 0;
    const how = g.match || 'contains';
    return result(
      how === 'not_contains' ? n === 0 : how.startsWith('count:') ? n === Number(how.slice(6)) : n > 0,
      how + ' ' + n + '건',
    );
  }
  return result(false, '모르는 채점기 ' + g.type);
}
export function judgePrompt(g: Grader, trace: Trace) {
  const lines = [];
  for (const e of trace.events) {
    if (e.tool === 'Skill') continue;
    const speaker = e.tool === 'message' ? 'assistant' : e.tool;
    const full = speaker === 'assistant' && g.name === 'no-viewer-link';
    lines.push('[' + speaker + '] ' + (full ? e.input : e.input.slice(0, 1500)));
    if (e.output && !e.input.includes('/SKILL.md')) lines.push('[output] ' + e.output.slice(0, 2000));
  }
  return (
    "You are grading an AI coding agent's transcript against a rubric. Reply with JSON only.\n\n## Rubric\n" +
    g.body +
    '\n\n## Transcript (in order; [Bash] = shell command the agent ran, [Edit] = file change, [assistant] = message to the user; the run ended after the last line — the user never replied)\n' +
    lines.join('\n') +
    '\n'
  );
}
export function verdict(name: string, i: number, trace: Trace, grades: Grade[]): Run {
  const failed = grades.filter((g) => !g.pass);
  return {
    case: name,
    run: i,
    trace,
    grades,
    pass: failed.length === 0,
    harness: !!failed.length && failed.every((g) => g.harness),
  };
}
export function harness(name: string, i: number, why: string) {
  return verdict(name, i, { events: [], seconds: 0, usage: {}, last_message: '', errors: [why] }, [
    { grader: 'harness', pass: false, harness: true, why },
  ]);
}
export function regrade(results: Run[], dirs: string[], keepFiles: boolean) {
  return results.map((r) => {
    const old = new Map(r.grades.map((g) => [g.grader, g]));
    if (old.has('harness')) return harness(r.case, r.run, old.get('harness')!.why);
    const grades = loadCase(r.case, dirs).graders.map((g) => {
      if (g.type === 'llm' || (keepFiles && typeof g.target === 'object' && g.target.path !== callsLog))
        return old.get(g.name) ?? { grader: g.name, pass: false, why: 'llm — 다시 돌려야 한다' };
      return grade(g, r.trace)!;
    });
    return { ...r, ...verdict(r.case, r.run, r.trace, grades) };
  });
}
export function exitCode(results: Run[]) {
  if (results.some((r) => !r.pass && !r.harness)) return 1;
  return !results.length || results.some((r) => r.harness) ? 3 : 0;
}
export function summary(results: Run[]) {
  const lines = [
    '\n| 케이스 | 통과 | 하네스 오류 | 시간(중앙) | MCP | help | 스킬 읽기 | 입력 토큰(캐시 제외) | 출력 토큰 |',
    '|---|---|---|---|---|---|---|---|---|',
  ];
  for (const [name, runs] of Map.groupBy(results, (r) => r.case)) {
    const ran = runs.filter((r) => !r.harness);
    const median = (pick: (t: Trace) => number) =>
      ran.map((r) => pick(r.trace)).sort((a, b) => a - b)[Math.floor(ran.length / 2)] ?? '-';
    const commands = (tool: string, match = '') =>
      median((t) => t.events.filter((e) => e.tool === tool && e.input.includes(match)).length);
    const values = [
      name,
      ran.filter((r) => r.pass).length + '/' + ran.length,
      runs.length - ran.length,
      ran.length ? Math.round(Number(median((t) => t.seconds ?? 0))) + 's' : '-',
      commands('Mcp'),
      commands('Mcp', '/help '),
      commands('Skill'),
      median((t) => (t.usage.input_tokens ?? 0) - (t.usage.cached_input_tokens ?? 0)),
      median((t) => t.usage.output_tokens ?? 0),
    ];
    lines.push('| ' + values.join(' | ') + ' |');
    for (const r of runs)
      for (const g of r.grades)
        if (!g.pass)
          lines.push(
            '|  ↳ ' +
              r.run +
              '회차 ' +
              g.grader +
              ' | ' +
              (g.harness ? '하네스 오류' : '실패') +
              ' | ' +
              g.why.replaceAll('|', '/') +
              ' |||||||',
          );
  }
  const ran = results.filter((r) => !r.harness);
  const detail = table(ran.map((r) => ({ case: r.case, seconds: r.trace.seconds ?? 0, detail: r.trace.detail })));
  if (detail) lines.push(detail);
  const passed = ran.filter((r) => r.pass).length;
  lines.push(
    '\n합계 ' +
      passed +
      '/' +
      ran.length +
      ' · 스킬 실패 ' +
      (ran.length - passed) +
      ' · 하네스 오류 ' +
      (results.length - ran.length),
  );
  return lines.join('\n');
}
