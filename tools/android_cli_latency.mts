import { execFileSync, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  chmodSync,
  existsSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { AgentInput } from '@prevue/agent';
import { argumentsOf, lap } from './edit_latency.mts';
import { Agent } from './edit-latency/agent.mts';
import { type Data, digest, hash, lines, same, select, shownAt } from './edit-latency/analysis.mts';
import { androidReport, buildLog, detailedCalls, judged } from './edit-latency/android-report.mts';
import {
  base,
  childEnv,
  checkWorkspace,
  commit,
  opened,
  prepare,
  prevue,
  pristine,
  prompts,
  read,
  RecordFile,
  replaced,
  repo,
  restore,
  screen,
  shas,
  size,
  strings,
  tabs,
  Watch,
  withPreview,
} from './edit-latency/runtime.mts';
import { capture } from './measure.mts';

const place = resolve(process.env.ANDROID_LATENCY_HOME || join(homedir(), '.cache/android-cli-latency'));
const home = join(place, 'home'),
  copy = join(place, 'pearl'),
  shim = join(place, 'bin');
const log = join(place, 'calls.jsonl'),
  state = join(place, 'state.json');
const moduleName = ':feature:pearl',
  pkg = 'com.example.pearl.feature.pearl.',
  fqn = pkg + 'DrinkDetailScreenKt.DrinkDetailScreenPreview';
const [otherScreen, otherTabs, otherStrings] = [screen, tabs, strings].map((file) => join(copy, relative(repo, file)));
const conditions = ['daemon', 'no-daemon', 'list', 'tree'];
const tools = [
  'Bash(android:*)',
  'Bash(jq:*)',
  'Bash(head:*)',
  'Bash(tail:*)',
  'Bash(wc:*)',
  'Bash(sort:*)',
  'Bash(mkdir:*)',
  'Bash(echo:*)',
  'Bash(mktemp:*)',
  'Bash(which:*)',
  'Bash(file:*)',
  'Bash(open:*)',
];
const empty = { images: [], trees: [] };
type Reference = { images: string[]; trees: string[]; said?: string };
const env = (): NodeJS.ProcessEnv => ({
  ...childEnv(),
  ANDROID_USER_HOME: home,
  ANDROID_HOME: process.env.ANDROID_HOME || join(homedir(), 'Library/Android/sdk'),
});
function renderers() {
  return (spawnSync('pgrep', ['-f', home + '/cli/packs/.*/preview/renderer'], { encoding: 'utf8' }).stdout || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(Number)
    .sort((a, b) => a - b);
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(', ') + ']';
  if (value && typeof value === 'object')
    return (
      '{' +
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([k, v]) => canonical(k) + ': ' + canonical(v))
        .join(', ') +
      '}'
    );
  return JSON.stringify(value).replace(/[\x7f-\uffff]/g, (s) => '\\u' + s.charCodeAt(0).toString(16).padStart(4, '0'));
}
export function outputs(text: string, since: number) {
  const images: Record<string, string> = {},
    trees: Record<string, string> = {};
  const named = [...text.matchAll(/"(?:imagePath|componentTreePath)":\s*("(?:[^"\\]|\\.)*")/g)].map((m) =>
    JSON.parse(m[1])
  );
  const plain = text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^\/.*\.(png|json)$/.test(l));
  for (const path of new Set<string>([...named, ...plain])) {
    const s = statSync(path, { throwIfNoEntry: false });
    if (!s?.isFile() || s.mtimeMs < since - 1000) continue;
    if (path.endsWith('.png')) images[path] = hash(readFileSync(path));
    else
      try {
        trees[path] = hash(canonical(JSON.parse(read(path))));
      } catch {}
  }
  return { images, trees };
}
async function android(args: string[], cwd: string) {
  const path = process.env
    .PATH!.split(':')
    .filter((dir) => dir !== shim)
    .join(':');
  const before = renderers(),
    at = Date.now();
  const done = await capture('android', args, { cwd, env: { ...env(), PATH: path } });
  const finished = Date.now(),
    after = renderers();
  const said = done.stdout + '\n' + done.stderr;
  const file = /Build log: (.+)/.exec(said)?.[1].trim();
  let built = {};
  if (file && existsSync(file)) built = buildLog(read(file));
  const call = {
    args,
    cwd,
    at,
    done: finished,
    code: done.code,
    ...outputs(said, at),
    renderers: [before, after],
    reused: args.includes('--daemon') && before.some((p) => after.includes(p)),
    ...built,
  };
  return { call, done };
}
async function render(cwd = copy, module = moduleName, names = [fqn], daemon = true, tree = false, image = true) {
  const out = mkdtempSync(join(place, 'render-'));
  try {
    const flags = [
      ...(daemon ? ['--daemon'] : []),
      ...(tree ? ['--component-tree'] : []),
      ...(image ? [] : ['--no-image']),
    ];
    const { call, done } = await android(
      ['preview', 'render', module, ...flags, ...names.map((n) => '--fqn=' + n), '--format=json', '--output=' + out],
      cwd
    );
    return { ...call, said: done.code ? (done.stdout + done.stderr).slice(-1500) : null };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}
async function release(cwd = copy) {
  await android(['preview', 'release'], cwd);
  for (const end = Date.now() + 10000; renderers().length && Date.now() < end; ) await delay(100);
  if (renderers().length) throw new Error('Android CLI 렌더러가 내려가지 않았다');
}
async function reference(cwd = copy, module = moduleName, names = [fqn]): Promise<Reference> {
  const call = await render(cwd, module, names, false, true);
  const images = Object.values(call.images).sort();
  return call.code || !images.length
    ? { ...empty, said: call.said ?? '' }
    : { images, trees: Object.values(call.trees).sort() };
}
const resetCopy = () => restore(copy, JSON.parse(read(state)).copy);
class Comparison extends RecordFile {
  constructor(args: Data) {
    super(args);
    this.write({ type: 'android-meta', ...(existsSync(state) ? JSON.parse(read(state)) : {}) });
  }
  log(layer: string, tool: string, condition: string, kind: string, n: number, data: Data) {
    const row = this.sample('sample', kind, n, {
      layer,
      tool,
      condition,
      ...data,
      ...(layer === 'script' && tool === 'prevue' && { client: 'sdk-subprocess' }),
    });
    const seen = judged(row),
      ms = seen.requestToResult;
    console.error(
      `  ${layer} ${tool} ${condition} ${kind} ${n}: ${
        ms == null ? '-' : (ms / 1000).toFixed(2) + 's'
      } ${seen.problems.join(' / ')}`
    );
  }
}
async function setup() {
  if (place === resolve(repo, '..')) throw Error('Android와 Prevue 측정 자리가 같다');
  mkdirSync(place, { recursive: true });
  checkWorkspace(place, state, [copy]);
  await prepare(1);
  mkdirSync(home, { recursive: true });
  rmSync(copy, { recursive: true, force: true });
  execFileSync('git', ['clone', '-q', repo, copy]);
  const { done } = await android(['skills', 'add', 'android-cli', '--agent=claude-code', '--project=' + copy], copy);
  const skill = join(copy, '.claude/skills/android-cli/SKILL.md');
  if (done.code || !existsSync(skill))
    throw new Error('공식 스킬을 설치하지 못했다: ' + done.stdout.slice(-400) + done.stderr.slice(-400));
  const id = commit(copy, 'android-cli skill');
  const version = (await android(['--version'], copy)).done.stdout.trim().split('\n').at(-1);
  writeFileSync(state, JSON.stringify({ android: version, copy: id, skill: digest(skill) }));
  mkdirSync(shim, { recursive: true });
  const quote = (s: string) => "'" + s.replaceAll("'", "'\\''") + "'";
  writeFileSync(
    join(shim, 'android'),
    `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(import.meta.filename)} shim "$@"\n`
  );
  writeFileSync(join(shim, 'open'), '#!/bin/sh\nexit 0\n');
  for (const name of ['android', 'open']) chmodSync(join(shim, name), 0o755);
  const first = await reference(copy, moduleName, [opened]);
  if (!first.images.length) throw new Error('Android CLI 가 Pearl 을 그리지 못했다: ' + first.said);
  console.error('Android CLI', version);
}
export function stringsWith(text: string, label: string, extra?: string) {
  return replaced(text, size('Size'), size(label) + (extra ? `\n    <string name="${extra}">Cup size</string>` : ''));
}
class Side {
  files: string[];
  code = base(screen);
  values = base(strings);
  label = 'Size';
  top = 24;
  constructor(android = false) {
    this.files = android ? [otherScreen, otherStrings] : [screen, strings];
  }
  put(broken = false, extra?: string) {
    const [kt, xml] = this.files;
    let source = withPreview(this.code, this.top, broken);
    if (extra) source = replaced(source, 'R.string.pearl_size)', 'R.string.' + extra + ')');
    for (const [file, text] of [
      [xml, stringsWith(this.values, this.label, extra)],
      [kt, source],
    ])
      if (read(file) !== text) writeFileSync(file, text);
    return Date.now();
  }
  turn(kind: string, n: number) {
    if (kind === 'text') this.label = this.label === 'Size' ? 'Cup size' : 'Size';
    if (kind === 'padding' || kind === 'recover') this.top = 64 - this.top;
    const extra = kind === 'new-string' ? `pearl_size_${n}_${Math.floor(Date.now() / 1000)}` : undefined;
    return () => this.put(false, extra);
  }
  key(kind = '') {
    return `('${kind === 'new-string' ? 'Cup size' : this.label}', ${this.top})`;
  }
}
type Step = { [K in 'show' | 'wait' | 'warmup']: [K, AgentInput<K>] }['show' | 'wait' | 'warmup'];
async function steps(input: Step[], w?: Watch, cwd = repo) {
  const calls = [];
  for (const [name, args] of input) {
    const at = Date.now();
    const answer = await prevue(name, args, w, false, cwd);
    const done = Date.now();
    const hashes: string[] = (answer.cards || []).map((c: Data) => digest(c.image)).filter(Boolean);
    calls.push({
      args: [name, args],
      at,
      done,
      code: answer.exitCode ?? 1,
      outcome: answer.outcome ?? null,
      images: Object.fromEntries(hashes.entries()),
      trees: {},
    });
    if (answer.exitCode !== 0) break;
  }
  return calls;
}
const launch = (file: string, resources?: string): Step[] => [
  ['warmup', { file, ...(resources && { resourcesFrom: resources }) }],
  ['show', { target: file }],
];
async function fresh(w?: Watch, file = screen, resources?: string, cwd = repo): Promise<Reference> {
  await prevue('stop', { project: cwd }, undefined, false, cwd);
  const call = (await steps(launch(file, resources), w, cwd)).at(-1)!;
  const images = Object.values(call.images).sort();
  if (call.code || !images.length) throw new Error(`기준 그림을 만들지 못했다: ${file} ${call.outcome}`);
  return { images, trees: [] };
}
type References = Record<string, Reference>;
async function references(side: Side, w?: Watch) {
  const table: References = {};
  for (const label of ['Size', 'Cup size'])
    for (const top of [24, 40]) {
      Object.assign(side, { label, top });
      side.put();
      const value = w ? await fresh(w, screen, ':app') : await reference();
      if (!value.images.length || (!w && !value.trees.length))
        throw new Error('기준 그림을 만들지 못했다: ' + value.said);
      table[side.key()] = value;
    }
  for (const k of (w ? ['images'] : ['images', 'trees']) as ('images' | 'trees')[])
    if (new Set(Object.values(table).map((v) => v[k][0])).size !== 4)
      throw new Error('편집이 그림이나 트리를 바꾸지 않는다');
  Object.assign(side, { label: 'Size', top: 24 });
  side.put();
  if (w && !same(await fresh(w, screen, ':app'), table[side.key()]))
    throw new Error('같은 소스를 다시 그린 그림이 다르다');
  return table;
}
async function sample(
  record: Comparison,
  w: Watch,
  side: Side,
  table: References,
  condition: string,
  kind: string,
  n: number,
  gap: number
) {
  const mine = condition === 'server',
    tree = condition === 'tree',
    cold = kind === 'cold',
    extra = kind === 'new-string';
  const draw = () => render(copy, moduleName, [fqn], condition !== 'no-daemon', tree, !tree);
  const wait = () => prevue('wait', { files: [strings, screen] }, w, false);
  if (cold) {
    side.top = n % 2 ? 40 : 24;
    if (mine) {
      await w.stop();
      pristine();
    } else {
      resetCopy();
      await render(copy, moduleName, [opened]);
      await release();
    }
  }
  if (extra) {
    side.label = 'Size';
    side.put();
    if (mine) await wait();
    else await draw();
  }
  if (mine && !cold) await w.settled(screen);
  const before = cold ? empty : table[side.key()];
  const change = side.turn(kind, n);
  if (kind === 'recover') {
    side.put(true);
    const failed = mine
      ? (await prevue('wait', { files: [screen] }, w, false)).outcome === 'CompileFailed'
      : (await draw()).code;
    if (!failed) throw new Error('오류 저장이 실패로 끝나지 않았다');
  }
  await delay(gap * 1000);
  const request = Date.now(),
    save = change();
  const raw: Data = { request, save, before, reference: table[side.key(kind)] };
  if (!mine) {
    const calls = [];
    if (condition === 'list') calls.push((await android(['preview', 'list', moduleName, '--format=json'], copy)).call);
    calls.push(await draw());
    record.log('script', 'android', condition, kind, n, { ...raw, calls, finished: Date.now() });
    if (extra) {
      side.put();
      await draw();
    }
    return;
  }
  const files = kind === 'text' ? [strings] : extra ? [strings, screen] : [screen];
  const calls = await steps(cold ? [['show', { target: screen }]] : [['wait', { files }]], w);
  if (extra && calls.at(-1)!.code) calls.push(...(await steps(launch(screen, ':app'), w)));
  const finished = Date.now();
  if (!cold && calls.at(-1)!.code) {
    await delay(1000);
    await prevue('wait', { files }, w, false);
  }
  const cards = await w.settled(screen);
  await w.untilShown(cards, request);
  const times = cards.filter((c) => c.sha).map((c) => shownAt(w.shown, w.shas, c, request));
  record.log('script', 'prevue', condition, kind, n, {
    ...raw,
    finished,
    calls,
    settled: shas(cards),
    shown: times.length && times.every(Boolean) ? Math.max(...(times as number[])) : null,
    log: w.since(request).log.map((l) => l.text),
  });
  if (cold) await w.stop();
}
async function script(record: Comparison, w: Watch, args: Data) {
  const kinds: string[] = args.only?.split(',') ?? ['cold', 'text', 'padding', 'recover', 'new-string'];
  pristine();
  resetCopy();
  const mine = new Side(),
    theirs = new Side(true);
  const a = await references(mine, w),
    b = await references(theirs);
  record.write({ type: 'references', prevue: a, android: b });
  if (kinds.includes('cold'))
    for (let n = 1; n <= args.runs; n++) {
      await sample(record, w, new Side(), a, 'server', 'cold', n, args.gap);
      await sample(record, w, new Side(true), b, 'daemon', 'cold', n, args.gap);
    }
  await render();
  mine.put();
  await prevue('show', { target: screen }, w);
  await w.settled(screen);
  if (!w.shown.length) {
    w.go(`http://127.0.0.1:${w.port}/`);
    await delay(2000);
  }
  for (const group of [['text', 'padding', 'recover'], ['new-string']])
    for (let n = 0; n <= args.runs; n++) {
      const i = n % conditions.length;
      const order = ['server', ...conditions.slice(i), ...conditions.slice(0, i)];
      if (n % 2 === 0) order.reverse();
      for (const k of group.filter((k) => kinds.includes(k)))
        for (const c of order)
          await sample(record, w, c === 'server' ? mine : theirs, c === 'server' ? a : b, c, k, n, args.gap);
    }
}
export function previewsIn(file: string) {
  const matches = read(file).matchAll(
    /@Preview[^\n]*(?:\n(?!fun |private fun |internal fun )[^\n]*)*\n(?:private |internal )?fun (\w+)/g
  );
  return [...new Set([...matches].map((m) => pkg + basename(file, '.kt') + 'Kt.' + m[1]))];
}
async function talk(
  args: Data,
  record: Comparison,
  n: number,
  name: string,
  kinds: string[],
  target: string,
  before: Reference = empty
) {
  const environment = env();
  environment.PATH = shim + ':' + environment.PATH;
  const agent = new Agent(args.model, join(record.folder, `${n}-android-${name}.jsonl`), environment, copy, tools, [
    '--add-dir',
    home,
    '/tmp',
    '/private/tmp',
    tmpdir(),
  ]);
  let cost = 0;
  try {
    await delay(5000);
    for (const [i, kind] of kinds.entries()) {
      const { start, events } = await agent.ask(prompts[kind].replace(repo, copy));
      const calls = detailedCalls(events, agent.pictures);
      const [finished, result] = events.find(([, e]) => e.type === 'result') ?? [null, null];
      const commands = existsSync(log) ? lines(log).filter((c) => c.at >= start) : [];
      const stamps = globSync('**/*.{kt,kts,xml,toml,properties}', { cwd: copy, exclude: ['**/build/**'] })
        .map((f) => statSync(join(copy, f)).mtimeMs)
        .filter((t) => t >= start);
      const names = target === otherScreen ? previewsIn(target) : [opened];
      const found = names.length ? await reference(copy, moduleName, names) : empty;
      const init = events.find(([, e]) => e.type === 'system' && e.subtype === 'init')?.[1];
      record.log('agent', 'android', 'agent', kind, n, {
        request: start,
        save: stamps.length ? Math.max(...stamps) : null,
        finished,
        calls,
        commands,
        reference: found,
        before,
        cost: result?.total_cost_usd ?? null,
        denied: result?.permission_denials?.map((d: Data) => d.tool_input) ?? [],
        error: !result || result.is_error ? '에이전트 실패' : null,
        init: init ? select(init, 'model claude_code_version skills mcp_servers') : null,
      });
      before = found;
      cost = Math.max(cost, result?.total_cost_usd || 0);
      if (finished == null) {
        for (const k of kinds.slice(i + 1))
          record.log('agent', 'android', 'agent', k, n, {
            request: Date.now(),
            save: null,
            finished: null,
            calls: [],
            commands: [],
            reference: empty,
            before: empty,
            error: '앞 요청이 끝나지 않아 건너뜀',
          });
        break;
      }
    }
  } finally {
    await agent.close();
  }
  return cost;
}
async function androidLap(args: Data, record: Comparison, n: number) {
  resetCopy();
  await render(copy, moduleName, [opened]);
  await release();
  let usd = await talk(args, record, n, 'edit', ['create', 'text', 'padding'], otherScreen);
  usd += await talk(args, record, n, 'open', ['open'], otherTabs);
  resetCopy();
  const side = new Side(true);
  side.put();
  const before = await reference();
  await render();
  side.top = 40;
  side.put(true);
  if (!(await render()).code) throw new Error('오류 저장이 실패로 끝나지 않았다');
  await delay(1000);
  usd += await talk(args, record, n, 'recover', ['recover'], otherScreen, before);
  record.write({ type: 'cost', tool: 'android', n, usd });
  return usd;
}

export class Borrowed {
  path: string;
  origin: Buffer;
  backup: string;
  private last: Buffer;
  constructor(file: string, folder = place) {
    this.path = file;
    this.origin = this.last = readFileSync(file);
    mkdirSync(folder, { recursive: true });
    this.backup = join(folder, `backup-${Date.now()}-${basename(file)}`);
    writeFileSync(this.backup, this.origin, { flag: 'wx' });
  }
  put(data: Buffer) {
    if (!this.last.equals(readFileSync(this.path)))
      throw new Error(`재는 동안 ${this.path} 가 바뀌어 덮지 않고 멈춘다. 원본: ${this.backup}`);
    writeFileSync(this.path, data);
    this.last = data;
    return Date.now();
  }
  restore() {
    this.put(this.origin);
  }
}
export function edited(origin: Buffer, [from, to]: [string, string]) {
  const raw = Buffer.from(from),
    index = origin.indexOf(raw);
  if (!raw.length || index < 0 || index !== origin.lastIndexOf(raw)) throw new Error('한 번만 있어야 한다: ' + from);
  return Buffer.concat([origin.subarray(0, index), Buffer.from(to), origin.subarray(index + raw.length)]);
}
async function target(args: Data) {
  const spec = JSON.parse(read(args.spec));
  const cwd = realpathSync(spec.repo),
    path = resolve(cwd, spec.file);
  const list: string[] = args.tools.split(',');
  if (list.includes('prevue') && (await prevue('status', { project: cwd }, undefined, false, cwd)).exitCode !== 3)
    throw new Error('이 저장소의 Prevue 서버가 이미 떠 있다 — 남의 서버와 섞이지 않게 멈춘다');
  const file = new Borrowed(path);
  const edits = Object.entries(spec.edits as Record<string, [string, string]>).map(([name, pair]) => ({
    name,
    texts: [file.origin, edited(file.origin, pair)],
  }));
  const record = new Comparison(args);
  record.write({ type: 'target', module: spec.module, fqn: spec.fqn, edits: spec.edits, backup: file.backup });
  console.error('원본', file.backup);
  const draw = () => render(cwd, spec.module, [spec.fqn]);
  const stop = () => prevue('stop', { project: cwd }, undefined, false, cwd);
  let interrupted = false;
  const interrupt = () => {
    interrupted = true;
  };
  process.on('SIGTERM', interrupt);
  process.on('SIGINT', interrupt);
  const put = (text: Buffer) => {
    if (interrupted) throw new Error('측정 취소');
    return file.put(text);
  };
  try {
    for (const tool of list) {
      const mine = tool === 'prevue';
      if (mine) {
        const calls = await steps(launch(path, spec.resourcesFrom), undefined, cwd);
        record.write({ type: 'target-first', tool, calls });
        console.error(
          '첫 준비',
          calls.map((c) => [c.outcome, Math.round((c.done - c.at) / 1000)])
        );
        const last = calls.at(-1)!;
        if (last.code) continue;
        if (Object.keys(last.images).length !== 1) throw new Error('프리뷰가 하나인 파일로 잰다');
      } else {
        const call = await draw();
        record.write({ type: 'target-first', tool, call });
        console.error(`첫 빌드 ${Math.round((call.done - call.at) / 1000)}s 코드 ${call.code} ${call.said || ''}`);
        if (call.code) continue;
      }
      const table = new Map<string, Reference[]>();
      for (const { name, texts } of edits) {
        const refs = [];
        for (const text of texts) {
          put(text);
          refs.push(
            mine ? await fresh(undefined, path, spec.resourcesFrom, cwd) : await reference(cwd, spec.module, [spec.fqn])
          );
        }
        if (refs.some((r) => !r.images.length) || same(refs[0].images, refs[1].images))
          throw new Error(name + ': 편집 전후의 기준 그림이 없거나 같다');
        table.set(name, refs);
        put(file.origin);
      }
      if (!mine) await draw();
      for (let n = 0; n <= args.runs; n++)
        for (const { name, texts } of edits)
          for (const at of [1, 0]) {
            await delay(args.gap * 1000);
            record.resetClock();
            const request = Date.now(),
              save = put(texts[at]);
            const calls = mine ? await steps([['wait', { files: [path] }]], undefined, cwd) : [await draw()];
            const [before, reference] = table.get(name)!;
            if (at)
              record.log('script', tool, mine ? 'server' : 'daemon', name, n, {
                request,
                save,
                finished: Date.now(),
                calls,
                reference,
                before,
              });
          }
      if (!mine) await release(cwd);
      put(file.origin);
    }
  } finally {
    try {
      file.restore();
    } finally {
      process.off('SIGTERM', interrupt);
      process.off('SIGINT', interrupt);
      if (list.includes('prevue')) await stop();
      if (list.includes('android')) await release(cwd);
      androidReport([record.path]);
    }
  }
}
async function main(args: Data) {
  if (args.command === 'report') return androidReport(args.records);
  if (args.command === 'prepare') return setup();
  if (args.tools && args.tools.split(',').some((k: string) => !['android', 'prevue'].includes(k)))
    throw new Error('--tools android,prevue');
  if (args.command === 'target') return target(args);
  const record = new Comparison(args);
  const w = await Watch.open();
  try {
    if (args.command === 'script') return await script(record, w, args);
    mkdirSync(record.folder);
    for (let n = args.start; n < args.start + args.rounds; n++) {
      const list: string[] = args.tools.split(',');
      for (const tool of n % 2 ? list : list.reverse()) {
        const cost = tool === 'prevue' ? await lap(w, args, record, n) : await androidLap(args, record, n);
        console.error(`바퀴 ${n} ${tool}: $${cost.toFixed(2)}`);
        if (cost > args.max_round_usd) {
          console.error(`한 바퀴가 $${args.max_round_usd} 를 넘었다 — 멈춘다`);
          return;
        }
      }
    }
  } finally {
    try {
      await w.stop();
      pristine();
      resetCopy();
      await release();
    } finally {
      await w.close();
    }
    androidReport([record.path]);
  }
}
if (import.meta.main) {
  if (process.argv[2] === 'shim') {
    const { call, done } = await android(process.argv.slice(3), process.cwd());
    process.stdout.write(done.stdout);
    process.stderr.write(done.stderr);
    appendFileSync(log, JSON.stringify(call) + '\n');
    process.exitCode = done.code;
  } else await main(argumentsOf(process.argv.slice(2), true));
}
