import { json, records, type Data, type Event } from './skill-eval-format.mts';
import {
  chmodSync,
  copyFileSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { tools } from '../src/mcp/src/tools.ts';

type Call = {
  type: 'mcp' | 'read' | 'edit' | 'shell' | 'skill';
  name?: string;
  args?: Data;
  target?: string;
  output?: string;
  images?: number;
  chars?: number;
};
const prefixes = ['mcp__plugin_prevue_prevue__', 'prevue/', 'prevue_prevue/'];
const skillFile = /\/skills\/(?:\w+\/)?prevue[\w-]*\/|\/(?:runtime|cli)\/help\/|SKILL\.md/;
const reads = /(?:^|[\s;&|("'])(cat|sed|head|tail|nl|less|rg|grep|ls|find|wc|awk)\s/;
const columns = {
  requests: '턴',
  prevue_tool: 'prevue 도구',
  skill_read: '스킬 읽기',
  file_read: '파일 읽기',
  image_read: '그림 읽기',
  edit: '편집',
  other_shell: '그 밖 셸',
  waits: 'wait',
  input: '입력',
  cache_read: '캐시 읽기',
  cache_write: '캐시 쓰기',
  output: '출력',
  first_input: '첫 요청 입력',
  body_chars: '응답 글자',
  images: '그림',
  tools_loaded: '도구 정의',
  tool_def_chars: '정의 글자',
};
export type Detail = Record<keyof typeof columns | 'cost' | 'next_given' | 'next_followed', number>;
type Row = { case: string; seconds: number; detail?: Detail | null };

function lastJson(text = '') {
  for (const candidate of [text.trim(), text.trim().split('\n').at(-1)!]) {
    try {
      return JSON.parse(candidate);
    } catch {}
  }
}
function kind({ type, target = '' }: Call) {
  if (type === 'mcp') return 'prevue_tool';
  if (type === 'edit') return 'edit';
  if (type === 'skill') return 'skill_read';
  if (type === 'read' && /\.png\b/i.test(target)) return 'image_read';
  if (type === 'read' || reads.test(target)) return skillFile.test(target) ? 'skill_read' : 'file_read';
  return 'other_shell';
}
export function measure(calls: Call[], usage: Partial<Detail> = {}) {
  const m = {
    ...Object.fromEntries(Object.keys(columns).map((k) => [k, 0])),
    next_given: 0,
    next_followed: 0,
    cost: 0,
    ...usage,
  } as Detail;
  let next: Data | undefined;
  for (const c of calls) {
    m[kind(c)]++;
    m.images += c.images ?? 0;
    if (c.type !== 'mcp' || c.name === 'help') continue;
    if (next) {
      const choice = next.choose;
      if (
        next.tool === c.name &&
        Object.entries(next.arguments ?? {}).every(([k, v]) => k === choice || isDeepStrictEqual(c.args?.[k], v))
      )
        m.next_followed++;
    }
    if (c.name === 'wait') m.waits++;
    m.body_chars += c.chars ?? 0;
    next = lastJson(c.output)?.nextCall;
    if (next) m.next_given++;
  }
  return m;
}
export function content(blocks: Data[] | string = []) {
  const items = Array.isArray(blocks) ? blocks : [];
  const output =
    typeof blocks === 'string'
      ? blocks
      : items
          .filter((b) => b.type === 'text')
          .map((b) => b.text)
          .join('\n');
  return { output, images: items.filter((b) => b.type === 'image').length, chars: Array.from(output).length };
}
function total(u: Data = {}) {
  return (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0);
}
export function claude(lines: string) {
  const uses: Data[] = [],
    results = new Map<string, Data[]>(),
    requests = new Map<string, Data>(),
    loaded = new Set<string>();
  let final: Data = {};
  for (const e of records(lines)) {
    const msg = e.message ?? {};
    if (e.type === 'assistant') {
      if (msg.id) requests.set(msg.id, msg.usage ?? {});
      for (const b of msg.content ?? []) if (b.type === 'tool_use') uses.push(b);
    } else if (e.type === 'user' && Array.isArray(msg.content)) {
      for (const b of msg.content)
        if (b.type === 'tool_result') {
          results.set(b.tool_use_id, b.content);
          if (Array.isArray(b.content))
            for (const ref of b.content) {
              if (ref.type === 'tool_reference' && prefixes.some((p) => ref.tool_name?.startsWith(p)))
                loaded.add(ref.tool_name);
            }
        }
    } else if (e.type === 'result') final = e;
  }
  const calls: Call[] = [];
  for (const { name, id, input: args = {} } of uses) {
    const details = { args, ...content(results.get(id)) };
    const prefix = prefixes.find((p) => name.startsWith(p));
    if (prefix) calls.push({ ...details, type: 'mcp', name: name.slice(prefix.length) });
    else if (['Write', 'Edit', 'NotebookEdit'].includes(name)) calls.push({ ...details, type: 'edit' });
    else if (name === 'Skill') calls.push({ ...details, type: 'skill' });
    else if (['Read', 'Glob', 'Grep'].includes(name))
      calls.push({ ...details, type: 'read', target: args.file_path || args.pattern || '' });
    else if (name === 'Bash') calls.push({ ...details, type: 'shell', target: args.command ?? '' });
  }
  const names = new Set([...loaded].map((name) => name.split(/__|\//).at(-1)));
  const u = final.usage ?? {};
  return measure(calls, {
    requests: requests.size,
    input: total(u),
    cache_read: u.cache_read_input_tokens ?? 0,
    cache_write: u.cache_creation_input_tokens ?? 0,
    output: u.output_tokens ?? 0,
    first_input: total(requests.values().next().value),
    tools_loaded: loaded.size,
    tool_def_chars: tools.filter((t) => names.has(t.name)).reduce((a, t) => a + Array.from(json(t)).length, 0),
    cost: final.total_cost_usd || 0,
  });
}
export function codex(trace: { events: Event[]; usage: Data; mcp_raw?: Data; other_items?: Data }, rollout = '') {
  const calls: Call[] = [];
  trace.events.forEach((e, i) => {
    if (e.tool === 'Mcp') {
      const [target, ...rest] = e.input.split(' ');
      if (!prefixes.some((p) => target.startsWith(p))) return;
      calls.push({
        type: 'mcp',
        name: target.split('/').at(-1),
        args: lastJson(rest.join(' ')) ?? {},
        ...(trace.mcp_raw?.[i] ?? content(e.output)),
      });
    } else if (e.tool === 'Bash') calls.push({ type: 'shell', target: e.input });
    else if (e.tool === 'Edit') calls.push({ type: 'edit' });
  });
  const declared = new Set<string>();
  let requests = 0,
    first = 0,
    chars = 0;
  for (const e of records(rollout)) {
    const p = e.payload ?? {};
    if (e.type === 'token_usage_record') {
      if (!requests++) first = p.usage?.input_tokens ?? 0;
    } else if (['custom_tool_call_output', 'function_call_output'].includes(p.type)) {
      const text = json(p.output);
      const names = [...text.matchAll(/(mcp__prevue__\w+)\(args/g)];
      if (names.length) chars += Array.from(text).length;
      for (const m of names) declared.add(m[1]);
    }
  }
  const u = trace.usage;
  return {
    ...measure(calls, {
      requests,
      first_input: first,
      tools_loaded: declared.size,
      tool_def_chars: chars,
      input: u.input_tokens ?? 0,
      cache_read: u.cached_input_tokens ?? 0,
      cache_write: u.cache_write_input_tokens ?? 0,
      output: u.output_tokens ?? 0,
    }),
    other_items: trace.other_items ?? {},
  };
}
function median(xs: number[]) {
  xs.sort((a, b) => a - b);
  return (xs[Math.floor(xs.length / 2)] + xs[Math.floor((xs.length - 1) / 2)]) / 2;
}
export function table(rows: Row[]) {
  const groups = Map.groupBy(
    rows.filter((r) => r.detail),
    (r) => r.case,
  );
  if (!groups.size) return '';
  const headings = ['케이스', '회', '시간', ...Object.values(columns), 'nextCall 그대로', '비용'];
  const lines = ['\n| ' + headings.join(' | ') + ' |', '|' + '---|'.repeat(headings.length)];
  for (const [name, group] of groups) {
    const ds = group.map((r) => r.detail!);
    const sum = (k: keyof Detail) => ds.reduce((s, d) => s + (d[k] || 0), 0);
    const given = sum('next_given');
    const cost = median(ds.map((d) => d.cost).filter(Boolean));
    const values = Object.keys(columns).map((k) => median(ds.map((d) => d[k as keyof Detail] ?? 0)));
    const cells = [
      name,
      ds.length,
      median(group.map((r) => r.seconds)) + 's',
      ...values,
      given ? sum('next_followed') + '/' + given : '',
      cost ? '$' + cost.toFixed(3) : '',
    ];
    lines.push('| ' + cells.join(' | ') + ' |');
  }
  return lines.join('\n');
}
function unseal(dir: string) {
  if (lstatSync(dir).isSymbolicLink()) return;
  chmodSync(dir, 0o700);
  for (const child of readdirSync(dir, { withFileTypes: true })) if (child.isDirectory()) unseal(join(dir, child.name));
}
function removeClaudeWorkspace(trace: string) {
  const logs = dirname(trace);
  const root = dirname(logs);
  if (!isAbsolute(root) || !basename(root).startsWith('e-')) return;
  if (!lstatSync(root).isDirectory() || !lstatSync(logs).isDirectory()) return;
  if (!lstatSync(join(root, 'sealed'), { throwIfNoEntry: false })?.isDirectory()) return;
  const dir = realpathSync(root);
  if (!dir.startsWith(realpathSync(tmpdir()) + sep)) return;
  unseal(dir);
  rmSync(dir, { recursive: true, force: true });
}
export function claudeReport(result: string, traces: string) {
  const agg = JSON.parse(readFileSync(result, 'utf8'));
  const rows: (Row & { run: number; pass: boolean })[] = [];
  for (const c of agg.cases ?? []) {
    if (!/^[\w-]+$/.test(c.name)) throw Error('잘못된 케이스 이름');
    let i = 0;
    for (const run of c.arms?.with ?? []) {
      const path = run.tracePath;
      let detail = null;
      i++;
      if (typeof path === 'string' && lstatSync(path, { throwIfNoEntry: false })?.isFile()) {
        const dest = join(traces, c.name, i + '.jsonl');
        mkdirSync(dirname(dest), { recursive: true });
        copyFileSync(path, dest);
        detail = claude(readFileSync(dest, 'utf8'));
        detail.cost = run.costUsd ?? detail.cost;
        removeClaudeWorkspace(path);
      }
      rows.push({ case: c.name, run: i, pass: !!run.passed, seconds: run.durationSeconds ?? 0, detail });
    }
  }
  writeFileSync(join(dirname(result), 'usage.json'), JSON.stringify(rows, null, 1));
  const report = table(rows);
  if (report) console.log(report);
  const failed = rows.filter((r) => !r.pass);
  if (failed.length) {
    const kept = join(dirname(dirname(resolve(result))), 'eval-failures', agg.startedAt.replace(/[^\w-]/g, '-'));
    mkdirSync(kept, { recursive: true });
    copyFileSync(result, join(kept, basename(result)));
    for (const r of failed)
      if (r.detail) {
        mkdirSync(join(kept, r.case), { recursive: true });
        const path = join(r.case, r.run + '.jsonl');
        copyFileSync(join(traces, path), join(kept, path));
      }
    console.log('\n실패한 회차 ' + failed.length + '개의 기록: ' + kept);
  }
  return agg;
}
if (import.meta.main) {
  if (process.argv.length === 5 && process.argv[2] === 'claude') claudeReport(process.argv[3], process.argv[4]);
  else {
    console.error('node tools/skill-eval-usage.mts claude <result.json> <traces>');
    process.exitCode = 2;
  }
}
