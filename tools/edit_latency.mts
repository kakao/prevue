import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { delay, runMeasurement } from './measure.mts';
import { parseArgs } from 'node:util';
import { Agent } from './edit-latency/agent.mts';
import {
  asks,
  boardCompletions,
  cardKey,
  type Data,
  digest,
  identity,
  progress,
  select,
  streamedWrites,
  type Turn,
} from './edit-latency/analysis.mts';
import { buildReport, report } from './edit-latency/report.mts';
import {
  base,
  bodyEdit,
  childEnv,
  opened,
  padding,
  prepare,
  prevue,
  pristine,
  prompts,
  read,
  repo,
  RecordFile,
  replaced,
  screen,
  shas,
  size,
  strings,
  tabs,
  Watch,
  withPreview,
} from './edit-latency/runtime.mts';

const assets = join(import.meta.dirname, 'edit-latency');
const buildTasks: Record<string, [string, string | null]> = {
  order: ['첨부한 화면과 같은 주문 내역을 기존 디자인 시스템으로 만들어 줘.', 'order-history-mock.png'],
  coupon: ['이 이미지를 참고해 Pearl에 어울리는 쿠폰함을 만들어 줘.', 'coupon-reference.png'],
  polish: ['상품 상세 화면이 답답해 보여. 더 세련되고 쓰기 편하게 개선해 줘.', null],
  padding: ['흰 패널의 위 여백만 24dp에서 40dp로 바꿔 줘.', null],
};
export function buildPrompt(kind: string) {
  const [text, image] = buildTasks[kind];
  if (!image) return text;
  const data = readFileSync(join(assets, image)).toString('base64');
  return [
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data } },
    { type: 'text', text },
  ];
}
export function scope(source: string, file: string) {
  const final = read(file);
  const wanted = withPreview(source, 40);
  if (wanted === final) return { applied: true, otherLines: 0 };
  const diff = spawnSync('diff', ['-U0', '-', file], { input: wanted, encoding: 'utf8' });
  if (diff.status !== 1) throw new Error('변경 줄을 비교할 수 없다');
  return {
    applied: final.includes(padding(40)) && !final.includes(padding(24)),
    otherLines: diff.stdout.split('\n').filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---)/.test(l)).length,
  };
}
async function broken(w: Watch, source: string, top: number) {
  writeFileSync(screen, withPreview(source, top, true));
  const r = await prevue('wait', { files: [screen] }, w, false);
  if (r.outcome !== 'CompileFailed') throw new Error('오류 저장이 실패로 끝나지 않았다: ' + JSON.stringify(r));
}
async function previewed(w: Watch) {
  await w.stop();
  pristine();
  writeFileSync(screen, withPreview(base(screen)));
  await prevue('show', { target: screen }, w);
  await prevue('wait', { files: [screen, strings] }, w);
}
async function finish(w: Watch, start: number, want?: string, answer?: Data, before?: Turn['before']) {
  const failed = answer && answer.exitCode !== 0;
  if (!answer || failed) {
    const saved = [...new Set(w.since(start).saves.map((s) => s.path))].sort();
    if (failed) await delay(1000);
    if (saved.length || failed) await prevue('wait', { files: saved.length ? saved : [want!] }, w, false);
  }
  const cards = await w.settled(want);
  await w.untilShown(cards, start, answer ? 10000 : 5000);
  return {
    request: start,
    finished: Date.now(),
    cards,
    before,
    memory: await w
      .get('/status')
      .then((r) => r.memory)
      .catch(() => null),
    ...w.since(start),
    ...(failed && { error: '응답 ' + (answer.outcome || answer.failure || answer.error || '없음') }),
  };
}
async function script(w: Watch, args: Data, record: RecordFile) {
  const source = base(screen),
    labels = base(strings);
  const gap = args.gap * 1000;
  const kinds: string[] = args.only?.split(',') ?? ['cold', 'text', 'padding', 'recover', 'open'];
  if (kinds.includes('cold'))
    for (let i = 0; i < args.runs; i++) {
      await w.stop();
      pristine();
      await delay(gap);
      const start = Date.now();
      writeFileSync(screen, withPreview(source, i % 2 ? 40 : 24));
      const answer = await prevue('show', { target: screen }, w, false);
      record.turn('script', 'cold', i + 1, await finish(w, start, screen, answer));
    }
  pristine();
  let top = 24;
  writeFileSync(screen, withPreview(source));
  await prevue('show', { target: screen }, w);
  await w.settled(screen);
  if (!w.shown.length) {
    w.go(`http://127.0.0.1:${w.port}/`);
    await delay(2000);
  }
  for (const kind of kinds.filter((k) => k !== 'cold'))
    for (let i = 0; i <= args.runs; i++) {
      await delay(gap);
      if (kind === 'open') {
        await prevue('show', { target: screen }, w);
        await w.settled(screen);
        await delay(gap);
      }
      const before = shas(await w.settled());
      if (['padding', 'recover', 'body'].includes(kind)) top = 64 - top;
      if (kind === 'recover') {
        await broken(w, source, top);
        await delay(gap);
      }
      const start = Date.now();
      if (kind === 'text') writeFileSync(strings, replaced(labels, size('Size'), size(i % 2 ? 'Size' : 'Cup size')));
      else if (kind === 'body') writeFileSync(screen, bodyEdit(source, top));
      else if (kind === 'padding' || kind === 'recover') writeFileSync(screen, withPreview(source, top));
      else if (kind !== 'open') throw new Error(kind);
      const answer =
        kind === 'open'
          ? await prevue('show', { target: opened, project: repo }, w, false)
          : await prevue('wait', { files: [kind === 'text' ? strings : screen] }, w, false);
      record.turn(
        'script',
        i ? kind : kind + '-first',
        i,
        await finish(w, start, kind === 'open' ? tabs : screen, answer, before)
      );
    }
}
async function talk(
  w: Watch,
  args: Data,
  record: RecordFile,
  n: number,
  name: string,
  kinds: string[],
  want: string,
  before?: Turn['before']
) {
  const agent = new Agent(args.model, join(record.folder, `${n}-${name}.jsonl`), childEnv(w));
  let cost = 0;
  try {
    await delay(5000);
    for (const [i, kind] of kinds.entries()) {
      const { start, events } = await agent.ask(prompts[kind]);
      const [finished, result] = events.find(([, e]) => e.type === 'result') ?? [null, null];
      const init = events.find(([, e]) => e.type === 'system' && e.subtype === 'init')?.[1];
      const turn = {
        ...(await finish(w, start, want, undefined, before)),
        finished,
        calls: agent.calls(events),
        answer: result?.result ?? null,
        cost: result?.total_cost_usd ?? null,
        ...(!result || result.is_error ? { error: '에이전트 실패' } : {}),
        ...(init && { init: select(init, 'model claude_code_version plugins mcp_servers skills memory_paths') }),
      };
      record.turn('agent', kind, n, turn);
      before = shas(turn.cards);
      cost = Math.max(cost, turn.cost || 0);
      if (finished == null) {
        for (const skipped of kinds.slice(i + 1))
          record.turn('agent', skipped, n, {
            request: Date.now(),
            cards: [],
            shown: [],
            shas: {},
            saves: [],
            log: [],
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
export async function lap(w: Watch, args: Data, record: RecordFile, n: number) {
  await w.stop();
  pristine();
  let usd = await talk(w, args, record, n, 'edit', ['create', 'text', 'padding'], screen);
  await previewed(w);
  usd += await talk(w, args, record, n, 'open', ['open'], tabs);
  await previewed(w);
  const before = shas(await w.settled(screen));
  await broken(w, base(screen), 40);
  await delay(1000);
  usd += await talk(w, args, record, n, 'recover', ['recover'], screen, before);
  record.write({ type: 'cost', n, usd });
  return usd;
}

export function buildCases(tasks: string[], n: number, progressive: boolean) {
  return tasks.flatMap((kind) =>
    (progressive ? (n % 2 ? ['A', 'B'] : ['B', 'A']) : ['']).map((condition) => ({ kind, condition }))
  );
}
async function buildTurn(w: Watch, args: Data, record: RecordFile, n: number, kind: string, condition: string) {
  await previewed(w);
  const before = await w.settled(screen);
  await w.untilShown(before, 0);
  const startShown = Object.fromEntries(
    w.shown.toSorted((a, b) => a.at - b.at).map((e) => [cardKey(e.url), identity(w, e.url)])
  );
  await delay(args.gap * 1000);
  const label = kind + (condition ? '-' + condition : '');
  const extra = ['--include-partial-messages'];
  if (condition === 'B') extra.push('--append-system-prompt', read(join(assets, 'progressive.md')));
  const agent = new Agent(
    args.model,
    join(record.folder, `${n}-${label}.jsonl`),
    childEnv(w),
    undefined,
    undefined,
    undefined,
    extra
  );
  const answer = async () => {
    await delay(5000);
    const { start, events } = await agent.ask(buildPrompt(kind), args.timeout);
    const results = events.filter(([, e]) => e.type === 'result');
    let firstResult, replied, error;
    if (results.length && asks(results.at(-1)![1].result, agent.calls(events))) {
      firstResult = results.at(-1)![0];
      replied = Date.now();
      const more = await agent.ask(
        '지금 Pearl 톤을 유지하는 쪽으로 네가 골라서 진행해.',
        Math.max(1, args.timeout - (Date.now() - start) / 1000)
      );
      events.push(...more.events);
      results.push(...more.events.filter(([, e]) => e.type === 'result'));
      if (asks(results.at(-1)![1].result, agent.calls(more.events))) error = '질문 2회';
    }
    const [finished, result] = results.at(-1) ?? [null, {} as Data];
    if (!results.length || (replied && results.length < 2)) error = '시간 초과';
    else if (result.is_error) error = '에이전트 실패';
    return { start, events, finished, result, firstResult, replied, error };
  };
  const { start, events, finished, result, firstResult, replied, error } = await answer().finally(() => agent.close());
  const seen = await finish(w, start);
  const boardFile = await w
    .get('/board')
    .then((r) => r.file)
    .catch(() => null);
  const init = events.find(([, e]) => e.type === 'system' && e.subtype === 'init')?.[1] ?? {};
  const raw = {
    ...seen,
    kind,
    startShas: shas(before),
    finished,
    firstResult,
    replied,
    error,
    calls: agent.calls(events),
    answer: result.result,
    cost: result.total_cost_usd || 0,
    usage: result.usage,
    modelUsage: result.modelUsage,
    init: select(init, 'model claude_code_version apiKeySource plugins mcp_servers'),
    writeStarts: streamedWrites(events),
    boardFile,
    startShown,
    ...(kind === 'padding' && { scope: scope(base(screen), screen) }),
  };
  record.sample('build', label, n, { raw });
  const got = progress(raw, {}, condition ? boardCompletions(events, boardFile) : undefined);
  const fmt = (v: number | null) => (v == null ? '-' : (v / 1000).toFixed(1) + 's');
  console.error(
    `  ${label} ${n}: 첫 변화 ${fmt(got.firstChange)} · 최장 정체 ${fmt(got.longestStall)} · 검증 ${fmt(
      got.verify
    )} · 완료 ${fmt(got.done)} · 변화 ${got.changes} · $${raw.cost.toFixed(2)} ${got.problems.join(' / ')}`
  );
  return raw.cost;
}

export function argumentsOf(args: string[], android = false) {
  const [command, ...rest] = args;
  const build = command === 'build',
    target = command === 'target';
  const allowed: Record<string, string[]> = {
    prepare: android ? [] : ['runs'],
    script: ['runs', 'only', 'gap'],
    agent: ['rounds', 'start', 'model', 'max-round-usd', ...(android ? ['tools'] : [])],
    report: [],
    ...(android
      ? { target: ['runs', 'gap', 'tools'] }
      : {
          build: ['rounds', 'start', 'model', 'timeout', 'gap', 'tasks', 'max-round-usd', 'progressive'],
          'build-report': ['labels'],
        }),
  };
  if (args.includes('--help') || args.includes('-h')) {
    const usage = Object.entries(allowed)
      .filter(([k]) => !Object.hasOwn(allowed, command) || k === command)
      .map(([name, opts]) => {
        const params = name === 'target' ? ' <spec.json>' : name.endsWith('report') ? ' <기록.jsonl>…' : '';
        return (
          name + params + ' ' + opts.map((key) => '[--' + key + (key === 'progressive' ? '' : ' 값') + ']').join(' ')
        );
      });
    console.log(
      'node tools/' +
        (android ? 'android_cli_latency' : 'edit_latency') +
        '.mts <명령>\n' +
        usage.join('\n') +
        '\nagent와 build는 실제 모델을 호출합니다.'
    );
    process.exit(0);
  }
  if (!Object.hasOwn(allowed, command)) throw new Error('명령: ' + Object.keys(allowed).join(', '));
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: target || command.endsWith('report'),
    options: Object.fromEntries(
      allowed[command].map((k) => [k, { type: k === 'progressive' ? ('boolean' as const) : ('string' as const) }])
    ),
  });
  const defaults: Data = {
    runs: command === 'prepare' ? 3 : target ? 10 : 30,
    only: null,
    gap: 1.5,
    rounds: build ? 3 : 10,
    start: 1,
    model: 'opus',
    'max-round-usd': build ? 10 : 2,
    tasks: Object.keys(buildTasks).join(','),
    timeout: 1200,
    progressive: false,
    tools: target ? 'android,prevue' : 'prevue,android',
    labels: null,
  };
  const result: Data = { command };
  for (const k of allowed[command]) {
    const value = values[k] ?? defaults[k];
    const numeric = typeof defaults[k] === 'number';
    if (
      numeric &&
      (!Number.isFinite(+value) || +value < 0 || (['runs', 'rounds', 'start'].includes(k) && !Number.isInteger(+value)))
    )
      throw new Error('--' + k);
    result[k.replaceAll('-', '_')] = numeric ? +value : value;
  }
  if ((target && positionals.length !== 1) || (command.endsWith('report') && !positionals.length))
    throw new Error('파일 경로가 필요하다');
  if (target) result.spec = positionals[0];
  if (command.endsWith('report')) result.records = positionals;
  return result;
}
async function main(args: Data) {
  if (args.command === 'report') return report(args.records);
  if (args.command === 'build-report') return buildReport(args.records, args.labels);
  if (args.command === 'prepare') return prepare(args.runs);
  const build = args.command === 'build';
  if (build && Object.keys(childEnv()).some((k) => k.startsWith('ANTHROPIC_API_KEY')))
    throw new Error('하위 실행 환경에 ANTHROPIC_API_KEY 가 있다 — 구독으로만 돌린다');
  const record = new RecordFile(args);
  if (args.command !== 'script') mkdirSync(record.folder);
  if (build) {
    const claude = execFileSync('claude', ['--version'], { encoding: 'utf8' }).trim();
    const files = readdirSync(assets).filter((k) => statSync(join(assets, k)).isFile() && !k.endsWith('.mts'));
    record.write({
      type: 'build-meta',
      claude,
      frames: join(record.folder, 'frames'),
      keep: record.folder,
      assets: Object.fromEntries(files.sort().map((k) => [k, digest(join(assets, k))])),
    });
  }
  const w = await Watch.open(build ? record.folder : undefined);
  try {
    if (args.command === 'script') await script(w, args, record);
    else {
      let spent = 0;
      for (let n = args.start; n < args.start + args.rounds; n++) {
        let cost = 0;
        if (build) {
          for (const { kind, condition } of buildCases(args.tasks.split(','), n, args.progressive)) {
            cost += await buildTurn(w, args, record, n, kind, condition);
            if (cost > args.max_round_usd) break;
          }
        } else cost = await lap(w, args, record, n);
        spent += cost;
        console.error(`바퀴 ${n}: $${cost.toFixed(2)} · 누적 $${spent.toFixed(2)}`);
        if (cost > args.max_round_usd) {
          console.error(`한 바퀴가 $${args.max_round_usd} 를 넘었다 — 멈춘다`);
          break;
        }
      }
    }
  } finally {
    try {
      await w.stop();
    } finally {
      try {
        pristine();
      } finally {
        await w.close();
      }
    }
    if (build) buildReport([record.path]);
  }
  if (!build) report([record.path]);
}
if (import.meta.main) await runMeasurement(() => main(argumentsOf(process.argv.slice(2))));
