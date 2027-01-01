import { globSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import {
  boardCompletions,
  type Data,
  type Event,
  lines,
  measured,
  progress,
  select,
  sum,
  summary,
} from './analysis.mts';
import { read } from './runtime.mts';
import { median } from '../measure.mts';

const conditions = 'commit product productSame renderer layoutlib args machine load';
export const table = (...cols: unknown[]) => console.log('| ' + cols.join(' | ') + ' |');
export const heading = (text: string) => {
  const cols = text.split('|');
  table(...cols);
  console.log('|' + '---|'.repeat(cols.length));
};
const sec = (v: number) => (v / 1000).toFixed(2);
const fmt = (v: number | null) => (v == null ? '-' : (v / 1000).toFixed(1));
const unique = (values: string[]) => [...new Set(values)].sort().join(', ');
export function report(paths: string[]) {
  const rows = paths.flatMap(lines);
  const turns: Data[] = rows.filter((r) => r.type === 'turn').map((r) => ({ ...r, ...measured(r.raw) }));
  for (const row of rows) if (row.type === 'meta') console.log('조건', JSON.stringify(select(row, conditions)));
  const cell = (v: Data) => (v ? `${sec(v.median)} / ${sec(v.p90)} / ${sec(v.max)} (${v.n})` : '-');
  const mb = (v: Data) => (v ? `${v.median} / ${v.max} (${v.n})` : '-');
  const groups = summary(turns);
  console.log('\n초, 중앙값 / p90 / 최댓값 (표본). 메모리는 요청 뒤 서버 상태의 MB, 중앙값 / 최댓값 (표본)\n');
  heading(
    '층|종류|표본|요청→표시|저장→표시|요청→에이전트 그림|요청→답 끝|호출|스킬 전 호출|실패한 호출|재시도|문제|옛 그림만 봄|질문으로 끝남|프리뷰 없는 show|그림 확인 누락|RSS MB|힙 MB|경로'
  );
  for (const r of groups)
    table(
      r.layer,
      r.kind,
      r.n,
      cell(r.requestToShown),
      cell(r.saveToShown),
      cell(r.requestToImage),
      cell(r.requestToDone),
      r.calls,
      r.preSkill,
      r.failedTotal,
      r.retryTotal,
      r.problems,
      r.agentStale,
      r.asked,
      r.showBeforePreview,
      r.missedImage,
      mb(r.rssMb),
      mb(r.heapMb),
      '{' +
        Object.entries(r.paths)
          .map(([k, v]) => `'${k}': ${v}`)
          .join(', ') +
        '}'
    );
  const names = Object.keys(groups[0]?.steps || {});
  console.log('\n단계 사이 중앙값(초)\n');
  heading('층|종류|' + names.join('|'));
  for (const r of groups) table(r.layer, r.kind, ...names.map((n) => (r.steps[n] == null ? '-' : sec(r.steps[n]))));
  for (const r of turns)
    if (r.problems.length) console.log(`문제 ${r.layer} ${r.kind} ${r.n}: ${r.problems.join(' / ')}`);
  const models = unique(turns.flatMap((r) => r.raw.init?.model || []));
  if (models) console.log('모델', models);
  console.log('서버가 떠 있을 때 이름으로 열기는 서버 로그가 없어 빌드 · 렌더 완료 시각이 없다');
  const costs = rows.filter((r) => r.type === 'cost').map((r) => r.usd);
  if (costs.length) console.log(`\n모델 비용 $${sum(costs).toFixed(2)} · 바퀴 중앙값 $${median(costs).toFixed(2)}`);
  const warm = rows.filter((r) => r.type === 'warmup');
  if (warm.length) console.log('빌드 설정 읽기', warm.map((r) => fmt(r.ms) + 's').join(', '));
}
export function usage(events: Event[]) {
  let tokens = 0,
    outputTokens = 0,
    cost = 0;
  for (const [, e] of events) {
    const u = e.event?.usage;
    if (e.type === 'stream_event' && e.event?.type === 'message_delta' && u) {
      for (const k of ['input_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens', 'output_tokens'])
        tokens += u[k] || 0;
      outputTokens += u.output_tokens || 0;
    }
    if (e.type === 'result') cost = e.total_cost_usd || cost;
  }
  return { tokens, outputTokens, cost };
}
type Build = { row: Data; got: Data };
export function paired(turns: Build[]) {
  const accepted = turns.filter((t) => !/-[AB]$/.test(t.row.kind));
  const pairs = Map.groupBy(
    turns.filter((t) => /-[AB]$/.test(t.row.kind)),
    ({ row }) => JSON.stringify([row.record, row.kind.slice(0, -2), row.n])
  );
  let excluded = 0;
  for (const group of pairs.values()) {
    if (group.length === 2 && group[0].row.kind !== group[1].row.kind && group.every((t) => !t.got.problems.length))
      accepted.push(...group);
    else excluded++;
  }
  return { accepted, excluded };
}
export function buildReport(paths: string[], labels?: string) {
  const named = labels ? JSON.parse(read(labels)) : {};
  const turns: Build[] = [],
    frames: number[] = [];
  let progressive = false;
  for (const record of paths)
    for (const row of lines(record)) {
      if (row.type === 'meta') {
        console.log('조건', JSON.stringify(select(row, conditions)));
        progressive ||= !!row.args.progressive;
      } else if (row.type === 'build-meta') {
        console.log('도구', JSON.stringify(select(row, 'claude assets')));
        frames.push(...globSync('*.jpg', { cwd: row.frames }).map((p) => Number(basename(p, '.jpg'))));
      } else if (row.type === 'build') {
        const trace = join(record.slice(0, -extname(record).length), `${row.n}-${row.kind}.jsonl`);
        const events: Event[] = lines(trace).map((e) => [e.at, JSON.parse(e.line)]);
        const completed = /-[AB]$/.test(row.kind) ? boardCompletions(events, row.raw.boardFile) : undefined;
        turns.push({ row: { ...row, record }, got: { ...progress(row.raw, named, completed), ...usage(events) } });
      }
    }
  console.log('\n초. 회차별\n');
  heading(
    '과제|회|첫 작성|첫 저장|첫 변화|상품명·가격|마지막 저장|최장 정체|검증|완료|변화|마지막 편집 전|저장|질문|토큰(출력)|녹화 없음|문제'
  );
  for (const { row: r, got: g } of turns) {
    const unseen = frames.length
      ? g.timeline.filter((c: Data) => !frames.some((f) => c.at - 50 <= f && f <= c.at + 1000)).length
      : '-';
    table(
      r.kind,
      r.n,
      fmt(g.firstWrite),
      fmt(g.firstSave),
      g.changes ? fmt(g.firstChange) : '미표시',
      fmt(g.firstContent),
      fmt(g.lastSave),
      fmt(g.longestStall),
      fmt(g.verify),
      fmt(g.done),
      g.changes,
      g.beforeLastEdit,
      g.saves,
      g.asked ? '예' : '',
      `${g.tokens} (${g.outputTokens})`,
      unseen,
      g.problems.join(' / ') + (g.outOfScope ? ' 범위 밖 변경' : '')
    );
  }
  const { accepted, excluded } = paired(turns);
  if (progressive) console.log(`교차 비교에서 미완료 또는 실패한 ${excluded}쌍 제외`);
  const groups = Map.groupBy(accepted, (t) => t.row.kind);
  for (const comparison of progressive ? [false, true] : [false]) {
    if (comparison) {
      console.log('\n성공 회차 중앙값 · A 기존 / B 점진적 · 컴파일 실패는 저장 후 갱신 로그 기준');
      heading('과제|주요 내용(초)|편집 호출|컴파일 실패|총 토큰|검증 누락(회)');
    } else {
      console.log('\n성공 회차 중앙값(초)\n');
      heading('과제|성공/전체|첫 변화|최장 정체|검증|완료|변화|마지막 편집 전');
    }
    for (const [kind, group] of groups) {
      const good = group.map((t) => t.got).filter((g) => !g.problems.length);
      const mid = (name: string, scale = 1) => {
        const v = good.map((g) => g[name]).filter((x) => x != null);
        return v.length ? median(v) / scale : null;
      };
      if (comparison)
        table(
          kind,
          mid('firstContent', 1000) ?? '-',
          mid('edits') ?? '-',
          mid('compileFailures') ?? '-',
          mid('tokens') ?? '-',
          good.filter((g) => g.verify == null).length + '/' + good.length
        );
      else
        table(
          kind,
          good.length + '/' + group.length,
          ...['firstChange', 'longestStall', 'verify', 'done'].map((k) => fmt(mid(k))),
          mid('changes') ?? '-',
          mid('beforeLastEdit') ?? '-'
        );
    }
  }
  const info = (key: string) => unique(turns.map((t) => t.row.raw.init?.[key] ?? 'None'));
  console.log(
    `\n모델 ${info('model')} · 인증 ${info('apiKeySource')} · 환산 비용 $${sum(turns.map((t) => t.got.cost)).toFixed(
      2
    )}`
  );
  console.log('변화 · 정체는 ms 단위 원값을 초로 적었다. 마지막 편집 전·상품명·가격은 라벨 파일이 있을 때만 채운다');
}
