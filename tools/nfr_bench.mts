import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { delay, signal, runMeasurement } from './measure.mts';
import { parseArgs } from 'node:util';
import type { AgentInput, Command } from '@prevue/agent';
import { repoKey } from '@prevue/launcher';
import { executionHome } from '../src/launcher/src/common.ts';
import { argv, root } from './dev_client.mts';
import { request } from './fixture_http.mts';
import { capture, elapsed, freePort, median, now, p90 } from './measure.mts';

const limits = {
  'NFR-11': ['콜드 — start → 첫 PNG 중앙값', 5000],
  'NFR-1': ['저장 → 첫 카드 중앙값', 1000],
  'NFR-1 p90': ['저장 → 첫 카드 p90', 1500],
  'NFR-1b': ['저장 → 보드 전부 중앙값', 3000],
  'NFR-12': ['다른 모듈 전환 중앙값', 1000],
  'NFR-6': ['반복 뒤 RSS — 마지막 10바퀴 중앙값(MB)', 2560],
  'NFR-6 봉우리': ['반복 중 RSS 최대(MB)', 3072],
  'NFR-14': ['유휴 감시 CPU(%)', 2],
  'NFR-4': ['무한 루프 렌더 → 실패 응답(ms)', 33000],
  'NFR-4 회복': ['실패 → 다른 프리뷰를 다시 그림(ms)', 10000],
  'NFR-19': ['낡은 탭 전환 → 첫 카드 중앙값', 1000],
  'NFR-19b': ['낡은 탭 전환 → 보드 전부 중앙값', 3000],
  'NFR-19c': ['낡지 않은 탭 전환 → 화면 중앙값', 200],
  'NFR-1 tabs': ['탭 10개 — 저장 → 첫 카드 중앙값, 탭 하나 대비 증분(%)', 10],
  'NFR-20': ['탭 10개 왕복 + 저장 — RSS 최대, 탭 하나 대비 증분(MB)', 150],
  'NFR-6 스트림': ['인터랙티브 + 스트림 조작 중 footprint 중앙값(MB)', 2560],
  'NFR-6 스트림 봉우리': ['인터랙티브 + 스트림 조작 중 footprint 최대(MB)', 3072],
  'NFR-6 스트림 조작': ['조작 실패 + 로그 예외 줄 + 서버 재시작', 0],
  'NFR-6 큰 기기': ['큰 기기 · 커스텀 상한 고르기 + 저장 중 footprint — 뒤 10바퀴 중앙값(MB)', 2560],
  'NFR-6 큰 기기 봉우리': ['큰 기기 · 커스텀 상한 고르기 + 저장 중 footprint 최대(MB)', 3072],
  'NFR-6 큰 기기 조작': ['고르기 · 저장 실패 + 로그 예외 줄 + 서버 재시작', 0],
} as const;
const hang =
  'package nfr.bench\n\nimport androidx.compose.runtime.Composable\nimport androidx.compose.ui.tooling.preview.Preview\n\n@Preview\n@Composable\nfun NfrHang() {\n    while (true) { }\n}\n';
const nia = join(homedir(), 'Desktop/Private/nowinandroid');
const projects = join(homedir(), '.prevue/projects');
const cache = join(root, '.cache/nfr');
const fixture = join(root, 'fixtures/pearl');
const fixtureSrc = join(fixture, 'feature/pearl/src/main/kotlin/com/example/pearl/feature/pearl');
export const read = (path: string) => readFileSync(path, 'utf8');

export function options(args: string[]) {
  const names = [
    'repo',
    'file',
    'other',
    'dump',
    'resources-from',
    'port',
    'cold',
    'saves',
    'interval',
    'switches',
    'rounds',
    'idle',
    'tab-rounds',
    'literal-at',
    'resource-at',
    'values',
    'stream-seeds',
    'stream-ops',
    'stream-every',
    'big-rounds',
    'big-quiet',
    'skip',
  ];
  if (args.includes('--help') || args.includes('-h')) {
    console.log(
      'node tools/nfr_bench.mts ' +
        names.map((key) => '[--' + key + ' 값]').join(' ') +
        '\n--skip cold,hot,switch,memory,tabswitch,tabs,idle,timeout,stream,big'
    );
    process.exit(0);
  }
  const { values: v } = parseArgs({
    args,
    options: Object.fromEntries(names.map((key) => [key, { type: 'string' as const }])),
  });
  function count(key: string, fallback: number) {
    const n = Number(v[key] ?? fallback);
    if (!(n >= 0 && Number.isFinite(n)) || (!['interval', 'big-quiet'].includes(key) && !Number.isInteger(n)))
      throw new Error('--' + key);
    return n;
  }
  return {
    repo: resolve(v.repo ?? nia),
    file: resolve(
      v.file ??
        nia +
          '/feature/foryou/impl/src/main/kotlin/com/google/samples/apps/nowinandroid/feature/foryou/impl/ForYouScreen.kt'
    ),
    other: resolve(
      v.other ?? nia + '/core/ui/src/main/kotlin/com/google/samples/apps/nowinandroid/core/ui/NewsResourceCard.kt'
    ),
    values: resolve(v.values ?? nia + '/feature/foryou/api/src/main/res/values/strings.xml'),
    dump: v.dump ?? 'feature_foryou_impl-demoDebug.json',
    resources: v['resources-from'] ?? 'app-demoDebug.json',
    literal: v['literal-at'] || '',
    resource: v['resource-at'] || '',
    skip: new Set(v.skip?.split(',')),
    port: count('port', 0),
    cold: count('cold', 3),
    saves: count('saves', 20),
    interval: count('interval', 1.5),
    switches: count('switches', 5),
    rounds: count('rounds', 30),
    idle: count('idle', 20),
    tabRounds: count('tab-rounds', 5),
    seeds: v['stream-seeds'] ?? '1,2',
    ops: count('stream-ops', 300),
    every: count('stream-every', 10),
    bigRounds: count('big-rounds', 30),
    quiet: count('big-quiet', 2),
  };
}

type Settings = ReturnType<typeof options>;
type Card = { rendered?: boolean; gen: number };
type Row = [string, string, number, number, boolean, string];
export class Bench {
  a: Settings;
  port: number;
  log: string;
  spike = join(root, '.cache/spike/nfr');
  home: string;
  file: string;
  text: string;
  original?: string;
  lastWrite?: string;

  rows: Row[] = [];
  raw: Record<string, unknown> = {};
  description: string[];

  constructor(a: Settings, port: number) {
    this.a = a;
    this.port = port;
    this.log = join(executionHome(), `servers/server-${port}.log`);
    const key = repoKey(a.repo);
    this.home = join(cache, '.prevue/projects', key);
    rmSync(join(this.home, 'server'), { recursive: true, force: true });
    mkdirSync(this.home, { recursive: true });
    for (const dump of [a.dump, a.resources].filter(Boolean)) {
      const source = join(projects, key, dump);
      if (basename(dump) !== dump || !existsSync(source))
        throw new Error('덤프가 없다: ' + source + ' — MCP warmup 으로 먼저 뜬다(대상 Gradle, 승인 필요)');
      copyFileSync(source, join(this.home, dump));
    }
    rmSync(this.spike, { recursive: true, force: true });
    mkdirSync(this.spike, { recursive: true });
    this.file = join(this.spike, basename(a.file));
    copyFileSync(a.file, this.file);
    this.text = read(this.file);
    if (a.literal && (!/\d/.test(a.literal) || this.text.split(a.literal).length !== 2))
      throw new Error('--literal-at 은 숫자가 든 조각이고 파일에 한 번만 있어야 한다');
    if (a.resource) {
      this.original = read(a.values);
      if (this.original.split(a.resource).length !== 2) throw new Error('--resource-at 은 파일에 한 번만 있어야 한다');
    }
    this.description = [
      `- 대상: \`${basename(a.file)}\`(${this.lines}줄) ↔ \`${basename(
        a.other
      )}\`. 복사본 \`.cache/spike/nfr/\`를 \`--watch\`, 덤프는 \`.cache/nfr/\`로 격리`,
      `- 저장 ${a.saves}회(첫 회 버림) · 간격 ${a.interval.toFixed(1)}초 · 콜드 ${a.cold}회 · 전환 ${
        a.switches
      }회 · 메모리 ${a.rounds}바퀴(모듈 왕복 + 저장) · 탭 ${a.tabRounds}바퀴`,
    ];
  }
  get lines() {
    return this.text.split('\n').length - 1;
  }
  row(key: keyof typeof limits, value: number, note = '') {
    const [title, limit] = limits[key];
    console.error(key, value, '—', note);
    this.rows.push([key, title, limit, value, value <= limit, note]);
  }
  async request<C extends Command>(name: C, input: AgentInput<NoInfer<C>>, timeout = 120) {
    const { code, stdout, stderr, ms } = await capture(process.execPath, argv(name, input, { port: this.port }), {
      timeout: timeout * 1000,
      signal: name === 'stop' ? undefined : signal,
    });
    return { code, out: stdout || stderr, ms };
  }
  async checked<C extends Command>(name: C, input: AgentInput<NoInfer<C>>) {
    const r = await this.request(name, input, 60);
    if (r.code) throw new Error(`${name} 실패(${r.code}): ${r.out.slice(-600)}`);
    return r.ms;
  }
  get(path: string) {
    return request(this.port, path, undefined, 5, undefined, signal);
  }
  post(path: string, body: object) {
    return request(this.port, path, body, 120, undefined, signal);
  }
  async start() {
    const { a } = this;
    signal.throwIfAborted();
    const args = argv(
      'start',
      {
        classpath: join(this.home, a.dump),
        watch: [this.spike],
        noOpen: true,
        show: this.file,
        ...(a.resources && { resourcesFrom: join(this.home, a.resources) }),
      },
      { port: this.port }
    );
    const t = now();
    const run = capture(process.execPath, args, { timeout: 120000, signal });
    let first;
    const done = run.then(
      (r) => ({ ...r, error: null }),
      (error) => ({ error, code: 1, stdout: '', stderr: '' })
    );
    while (
      !signal.aborted &&
      run.child.exitCode === null &&
      !run.child.signalCode &&
      first === undefined &&
      elapsed(t) < 120000
    ) {
      const board = await this.get('/board').catch(() => null);
      if (board?.cards?.some((c: Card) => c.rendered)) first = elapsed(t);
      await delay(50).catch(() => {});
    }
    const r = await done;
    if (r.error) throw r.error;
    if (r.code) throw new Error(`start 실패(${r.code}): ${r.stdout.slice(-800)} ${r.stderr.slice(-800)}`);
    return [first ?? elapsed(t), elapsed(t)];
  }
  async stop() {
    await this.checked('stop', {});
  }
  writeValues(text: string) {
    if (text !== this.original) signal.throwIfAborted();
    if (read(this.a.values) !== (this.lastWrite ?? this.original))
      throw new Error('다른 편집이 있어 덮어쓰지 않는다: ' + this.a.values);
    writeFileSync(this.a.values, text);
    this.lastWrite = text;
  }
  restore() {
    if (this.original !== undefined && this.lastWrite !== undefined) this.writeValues(this.original);
  }
  save(i: number) {
    const { resource, literal, values } = this.a;
    if (resource) {
      this.writeValues(this.original!.replace(resource, () => resource + ' ' + (1 + (i % 2))));
      return values;
    }
    const text = literal
      ? this.text.replace(literal, () => literal.replace(/\d+/, (d) => String(+d + 1 + (i % 2))))
      : this.text + `// nfr ${i}\n`;
    writeFileSync(this.file, text);
    return this.file;
  }
  offset() {
    return statSync(this.log, { throwIfNoEntry: false })?.size ?? 0;
  }
  logs(off: number) {
    return readFileSync(this.log).subarray(off).toString().split('\n');
  }
  reload(off: number) {
    return this.logs(off).filter((line) => /(^| )reload /.test(line));
  }
  async cold() {
    const firstMs = [],
      boardMs = [];
    for (let i = 0; i < this.a.cold; i++) {
      if (i) await this.stop();
      const [first, board] = await this.start();
      firstMs.push(first);
      boardMs.push(board);
    }
    this.raw.cold = { firstMs, boardMs };
    this.row('NFR-11', median(firstMs), `${firstMs.length}회 [${firstMs}] · 보드 완료까지 [${boardMs}]`);
  }
  async saveTime(i: number, tab = false) {
    const offset = this.offset();
    const saved = this.save(i);
    const r = await this.request('wait', { files: [tab ? this.file : saved] }, 60);
    const lines = this.reload(offset);
    const match = /ok=true .*saveToScreen=(\d+)ms/.exec(lines.join('\n'));
    if (r.code || !match)
      throw new Error(`저장 ${i}: wait ${r.code} 또는 reload 줄 없음 — ${r.out.slice(-600)} ${lines}`);
    return { first: +match[1], board: r.ms, fast: lines.some((line) => / (literals|resources)\s*$/.test(line)) };
  }
  async hot() {
    const { interval, saves, literal, resource } = this.a;
    const firstMs = [],
      boardMs = [];
    let fast = 0;
    for (let i = 0; i <= saves; i++) {
      await delay(interval * 1000);
      const sample = await this.saveTime(i);
      if (!i) continue;
      firstMs.push(sample.first);
      boardMs.push(sample.board);
      if (sample.fast) fast++;
    }
    this.raw.hot = { firstMs, boardMs, [resource ? 'resourceSaves' : 'literalSaves']: fast };
    const how = resource
      ? ` · values 저장 \`${resource}\`(${basename(this.a.values)}) — 값만 넣기 ${fast}/${saves}회`
      : literal
      ? ` · 리터럴 저장 \`${literal}\` — 빠른 경로 ${fast}/${saves}회`
      : '';
    this.row('NFR-1', median(firstMs), `${this.lines}줄 · ${saves}회${how}`);
    this.row('NFR-1 p90', p90(firstMs));
    this.row('NFR-1b', median(boardMs), `보드 ${(await this.get('/board')).cards.length}장`);
  }
  async switch() {
    const ms = [];
    for (let i = 0; i < this.a.switches; i++) {
      ms.push(await this.checked('show', { target: this.a.other }));
      await this.checked('show', { target: this.file });
    }
    this.raw.switch = ms;
    this.row('NFR-12', median(ms), `${basename(this.file)} → ${basename(this.a.other)} · SDK 프로세스 벽시계 [${ms}]`);
  }
  async memory() {
    const rssMb = [],
      heapUsedMb = [];
    for (let i = 0; i < this.a.rounds; i++) {
      await this.checked('show', { target: this.a.other });
      await this.checked('show', { target: this.file });
      await this.checked('wait', { files: [this.save(1000 + i)] });
      const m = (await this.get('/status')).memory;
      rssMb.push(m.rssMb);
      heapUsedMb.push(m.heapUsedMb);
      console.error(`  바퀴 ${i + 1} RSS ${m.rssMb} · 힙 ${m.heapUsedMb} MB`);
    }
    Object.assign(this.raw, { rssMb, heapUsedMb });
    this.row(
      'NFR-6',
      median(rssMb.slice(-10)),
      `모듈 왕복 + 저장 ${rssMb.length}바퀴 · 처음 ${rssMb[0]} → 끝 ${rssMb.at(-1)}MB · 힙 사용 ${Math.min(
        ...heapUsedMb
      )}~${Math.max(...heapUsedMb)}MB`
    );
    this.row('NFR-6 봉우리', Math.max(...rssMb));
  }
  async idle() {
    await delay(this.a.idle * 1000);
    const { watch = {}, valuesWatch = {} } = await this.get('/status');
    Object.assign(this.raw, { watch, valuesWatch });
    this.row(
      'NFR-14',
      +(+(watch.cpuPct ?? Infinity) + Number(valuesWatch.cpuPct ?? 0)).toFixed(2),
      `유휴 ${this.a.idle}초 · 감시 파일 ${watch.files}(대형 앱 규모는 .kt 4,590) · values ${
        valuesWatch.files ?? 0
      }개 ${valuesWatch.cpuPct ?? 0}%`
    );
  }
  async timeout() {
    const target = join(this.spike, 'NfrHang.kt');
    writeFileSync(target, hang);
    const t = now();
    const { code: rc, out, ms: showMs } = await this.request('show', { target });
    let failedMs = null,
      backMs = null;
    const tries = [];
    while (backMs === null && elapsed(t) < 120000) {
      const r = await this.request('show', { target: this.file }, 60).catch((error) => {
        if (!error.killed) throw error;
        return { code: -1, ms: 60000, out: 'SDK 60초 무응답' };
      });
      tries.push({ rc: r.code, ms: r.ms, out: r.out.slice(-300) });
      if (!r.code && JSON.parse(r.out.trim().split('\n').at(-1)!).ok) backMs = elapsed(t);
      else if (failedMs === null && (r.out.includes('TIMEOUT') || r.code === 3)) failedMs = elapsed(t);
    }
    this.raw.hang = { rc, showMs, out: out.slice(-800), failedMs, backMs, tries };
    this.row('NFR-4', failedMs ?? Infinity, `show 자체는 ${showMs}ms(컴파일 전 빈 이미지)`);
    this.row(
      'NFR-4 회복',
      backMs && failedMs !== null ? backMs - failedMs : Infinity,
      '다시 그리기까지 ' + (backMs ? backMs + 'ms' : '못 함')
    );
  }
  async showTimed(target: string) {
    const t = now();
    const shown = this.post('/show', { target, by: 'nfr' }).catch((error) => ({ error: String(error) }));
    let first, whole;
    const want = realpathSync(target);
    while (whole === undefined && elapsed(t) < 60000) {
      const board = await this.get('/board').catch(() => null);
      if (board?.file && realpathSync(board.file) === want) {
        const cards: Card[] = board.cards ?? [];
        if (cards.some((c) => c.rendered && c.gen === board.gen)) first ??= elapsed(t);
        if (cards.length && cards.every((c) => c.rendered != null && c.gen === board.gen)) whole = elapsed(t);
      }
      await delay(10);
    }
    const answer = await shown;
    if (answer.error || !answer.tab || first === undefined || whole === undefined)
      throw new Error('탭 전환 실패: ' + JSON.stringify(answer).slice(-600));
    return { first, whole };
  }
  async closeOthers() {
    for (const tab of (await this.get('/status')).tabs ?? []) {
      const target = tab.fqn || tab.file;
      if (target && resolve(target) !== this.file) await this.post('/close', { target });
    }
  }
  async tabswitch() {
    await this.closeOthers();
    await this.showTimed(this.a.other);
    const staleFirstMs = [],
      staleBoardMs = [],
      freshMs = [];
    for (let i = 0; i < this.a.switches; i++) {
      this.save(2000 + i);
      await this.checked('wait', { files: [this.file] });
      const { first, whole } = await this.showTimed(this.file);
      staleFirstMs.push(first);
      staleBoardMs.push(whole);
      freshMs.push((await this.showTimed(this.a.other)).first);
    }
    this.raw.tabSwitch = { staleFirstMs, staleBoardMs, freshMs };
    this.row('NFR-19', median(staleFirstMs), `${basename(this.file)} 탭 · ${staleFirstMs.length}회 [${staleFirstMs}]`);
    this.row('NFR-19b', median(staleBoardMs), JSON.stringify(staleBoardMs));
    this.row('NFR-19c', median(freshMs), `${basename(this.a.other)} 탭 · [${freshMs}]`);
  }
  async tabRounds(files: string[], keep: boolean) {
    const firstMs = [],
      rssMb = [];
    for (let i = 0; i < this.a.tabRounds; i++) {
      for (const file of [...files.slice(1), files[0]]) {
        const { tabs } = await this.get('/status');
        await this.showTimed(file);
        if (!keep)
          for (const tab of tabs) {
            const target = tab.fqn || tab.file;
            if (tab.active && target && resolve(target) !== file) await this.post('/close', { target });
          }
      }
      firstMs.push((await this.saveTime(3000 + i + (keep ? 100 : 0), true)).first);
      rssMb.push((await this.get('/status')).memory.rssMb);
    }
    return { firstMs, rssMb };
  }
  async tabs() {
    const files = [this.file, this.a.other];
    outer: for (const mod of (await this.get('/status')).modules) {
      const cwd = join(this.a.repo, ...mod.split(':'), 'src/main');
      for (const file of globSync('**/*.kt', { cwd })
        .sort()
        .map((f) => join(cwd, f))) {
        if (
          !files.includes(file) &&
          read(file).includes('@Preview') &&
          (await this.post('/previews', { file })).previews?.length
        )
          files.push(file);
        if (files.length === 10) break outer;
      }
    }
    if (files.length < 10) throw new Error(`탭 10개를 채울 @Preview 파일이 모자라다(${files.length})`);
    await this.closeOthers();
    const one = await this.tabRounds(files, false),
      many = await this.tabRounds(files, true);
    const open = (await this.get('/status')).tabs.length;
    this.raw.tabs = { files, one, many, open };
    const m1 = median(one.firstMs),
      m10 = median(many.firstMs);
    this.row(
      'NFR-1 tabs',
      +(((m10 - m1) * 100) / m1).toFixed(1),
      `탭 하나 ${m1}ms → 탭 ${open}개 ${m10}ms · ${many.firstMs.length}바퀴`
    );
    const peak1 = Math.max(...one.rssMb),
      peak10 = Math.max(...many.rssMb);
    this.row(
      'NFR-20',
      peak10 - peak1,
      `탭 하나 최대 ${peak1}([${one.rssMb}]) → 탭 ${open}개 최대 ${peak10}([${many.rssMb}])MB`
    );
  }
  async run(steps: () => Promise<void>) {
    try {
      signal.throwIfAborted();
      await steps();
      signal.throwIfAborted();
    } finally {
      try {
        await this.stop();
      } finally {
        this.restore();
        rmSync(this.spike, { recursive: true, force: true });
      }
    }
  }
}

function report(benches: Bench[], sha: string) {
  const now = new Date();
  const when = new Date(+now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
  console.log(
    `## ${when.slice(0, 10)} · ${benches
      .map((b) => basename(b.a.repo))
      .join(' · ')} · \`${sha}\` · NFR 통합 측정(SDK 프로세스 기동 포함, 셸 제외 · \`tools/nfr_bench.mts\`)\n`
  );
  console.log(benches.flatMap((b) => b.description).join('\n') + '\n');
  const rows = benches.flatMap((b) => b.rows);
  console.log('| NFR | 무엇 | 상한 | 값 | 판정 | 비고 |\n|---|---|---|---|---|---|');
  for (const [key, name, limit, value, ok, note] of rows) {
    console.log(`| ${key} | ${name} | ${limit} | ${value} | ${ok ? '통과' : '**넘음**'} | ${note} |`);
  }
  const path = join(cache, when.replace(/[-:]/g, '').replace('T', '-') + '.json');
  const raw = Object.assign({}, ...benches.map((b) => b.raw));
  writeFileSync(path, JSON.stringify({ sha, client: 'sdk-subprocess', raw, rows }, null, 1));
  console.log(`\n원값: \`${relative(root, path)}\``);
  return rows.every((r) => r[4]);
}

async function main(a: Settings) {
  const sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  const benches: Bench[] = [];
  const steps = ['cold', 'hot', 'switch', 'memory', 'tabswitch', 'tabs', 'idle', 'timeout'] as const;
  const dump = 'feature_pearl-debug.json',
    resources = 'app-debug.json';
  if (
    (!a.skip.has('stream') || !a.skip.has('big')) &&
    ![dump, resources].every((d) => existsSync(join(projects, repoKey(fixture), d)))
  ) {
    throw new Error('픽스처 덤프가 없다 — node tools/viewer-up.mts 또는 --skip stream,big');
  }
  if (!steps.every((step) => a.skip.has(step))) {
    const b = new Bench(a, a.port || (await freePort()));
    benches.push(b);
    await b.run(async () => {
      if (a.skip.has('cold')) await b.start();
      for (const step of steps) if (!a.skip.has(step)) await b[step]();
    });
  }
  for (const kind of ['stream', 'big'] as const) {
    if (a.skip.has(kind)) continue;
    const { measureFixture } = await import('./nfr_fixture.mts');
    const file = join(fixtureSrc, kind === 'stream' ? 'PearlApp.kt' : 'AdaptivePreviews.kt');
    const b = new Bench({ ...a, repo: fixture, file, dump, resources, resource: '', literal: '' }, await freePort());
    benches.push(b);
    try {
      await b.run(() => measureFixture(b, kind));
    } catch (error) {
      signal.throwIfAborted();
      b.row(kind === 'stream' ? 'NFR-6 스트림' : 'NFR-6 큰 기기', Infinity, '멈춤: ' + error);
    }
  }
  return benches.length && report(benches, sha);
}
if (import.meta.main)
  await runMeasurement(async () => {
    const ok = await main(options(process.argv.slice(2)));
    signal.throwIfAborted();
    process.exitCode = ok ? 0 : 1;
  });
