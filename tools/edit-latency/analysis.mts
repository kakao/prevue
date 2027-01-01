import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { median, p90 } from '../measure.mts';

export type Data = Record<string, any>;
export type Event = [number, Data];
export type Call = {
  name: string;
  at: number;
  done?: number;
  failed?: boolean;
  imageShas?: string[];
  input?: string;
  tree?: boolean;
};
export type Card = { url: string; sha: string | null; thumbSha?: string | null; ok: boolean };
export type Save = { at: number; path: string; file: string; sha?: string };
export type Shown = { at: number; url: string };
export type Turn = {
  request: number;
  saves: Save[];
  cards: Card[];
  shown: Shown[];
  log: { at: number; text: string }[];
  shas: Data;
  calls?: Call[];
  kind?: string;
  finished?: number | null;
  error?: string;
  answer?: string;
  memory?: Data;
  before?: (string | null)[];
  pixels?: Data;
  startShown?: Data;
  boardFile?: string;
  replied?: number;
  firstResult?: number;
  scope?: { applied: boolean; otherLines: number };
  writeStarts?: { at: number; name: string }[];
};
export const MCP = 'mcp__plugin_prevue_prevue__';
export const edits = ['text', 'padding', 'recover', 'body'];
const writers = ['Edit', 'Write', 'MultiEdit'];
export const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
export function digest(path: string) {
  try {
    return hash(readFileSync(path));
  } catch {
    return null;
  }
}
export function real(path: string) {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
export const select = (obj: Data, keys: string) => Object.fromEntries(keys.split(' ').map((k) => [k, obj[k] ?? null]));
export const lines = (file: string): Data[] =>
  readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((s) => JSON.parse(s));
export const blocks = (event: Data): Data[] =>
  ['assistant', 'user'].includes(event.type) && Array.isArray(event.message?.content) ? event.message.content : [];
export const asks = (text: string | undefined, calls: Call[]) =>
  calls.some((c) => c.name === 'AskUserQuestion') || /[?？]\s*$/m.test(text || '');

function answers(block: Data): Data[] {
  const texts =
    typeof block.content === 'string'
      ? [block.content]
      : (block.content ?? []).filter((b: Data) => b.type === 'text').map((b: Data) => b.text);
  return texts.flatMap((text: string) => {
    try {
      const answer = JSON.parse(text.trim().split('\n').at(-1)!);
      if (answer && typeof answer === 'object') return [answer];
    } catch {}
    return [];
  });
}
export function boardCompletions(events: Event[], board?: string) {
  const completed = new Set<number>();
  if (board)
    for (const [at, event] of events)
      for (const b of blocks(event)) {
        if (
          b.type === 'tool_result' &&
          !b.is_error &&
          answers(b).some((r) => r.exitCode === 0 && typeof r.file === 'string' && real(r.file) === real(board))
        )
          completed.add(at);
      }
  return completed;
}
export function callsOf(events: Event[], pictures: Data) {
  const calls: Call[] = [];
  const byId = new Map<string, Call>();
  for (const [at, event] of events)
    for (const b of blocks(event)) {
      if (b.type === 'tool_use') {
        const call = { at, name: b.name };
        calls.push(call);
        byId.set(b.id, call);
      }
      const call = byId.get(b.tool_use_id);
      if (b.type !== 'tool_result' || !call) continue;
      const seen = pictures[b.tool_use_id];
      call.done = at;
      call.failed = !!b.is_error || answers(b).some((r) => r.exitCode);
      call.imageShas = seen
        ? [seen]
        : !Array.isArray(b.content)
        ? []
        : b.content.flatMap((c: Data) =>
            c.type === 'image' && c.source?.data ? [hash(Buffer.from(c.source.data, 'base64'))] : []
          );
    }
  return calls;
}
export function streamedWrites(events: Event[]) {
  return events.flatMap(([at, e]) => {
    const b = e.event?.content_block;
    return e.type === 'stream_event' && b?.type === 'tool_use' && writers.includes(b.name)
      ? [{ at, name: b.name }]
      : [];
  });
}
export function shownAt(shown: Shown[], shas: Data, card: Card, since: number) {
  return (
    shown.toSorted((a, b) => a.at - b.at).find((e) => e.at >= since && (e.url === card.url || shas[e.url] === card.sha))
      ?.at ?? null
  );
}
const pictures = (cards: Card[]) => new Set(cards.flatMap((c) => [c.sha, c.thumbSha].filter(Boolean)));
const delta = (at: number | null | undefined, start?: number | null) =>
  at == null || start == null ? null : at - start;
export function measured(turn: Turn) {
  const { request, saves, calls = [] } = turn;
  const save = saves.length ? Math.max(...saves.map((s) => s.at)) : null;
  const since = save || request;
  const cards = turn.cards.filter((c) => c.ok && c.sha);
  const times = cards.map((c) => shownAt(turn.shown, turn.shas, c, since));
  const shown = times.length && times.every(Boolean) ? Math.max(...(times as number[])) : null;
  let built = null,
    rendered = null,
    path = null;
  for (const { at, text } of turn.log) {
    const hit = /reload \[.*?\]: ok=true detect=(\d+)ms wait=(\d+)ms compile=(\d+|null)ms .*saveToScreen=(\d+)ms/.exec(
      text
    );
    if (hit && save && at >= save) {
      built = save + +hit[1] + +hit[2] + (+hit[3] || 0);
      rendered = save + +hit[4];
      path = / (literals|resources)$/.exec(text)?.[1] || 'compile';
    } else if (text.startsWith('show ') && text.includes(': ok=true')) {
      rendered = at;
      path = 'start';
      const took = /render=(\d+)ms/.exec(text);
      built = took ? at - +took[1] : null;
    }
  }
  const prevue = calls.filter((c) => c.name.startsWith(MCP));
  const images = calls.filter((c) => c.imageShas?.length && c.done! >= since);
  const fresh = pictures(cards);
  const agentImage = images.find((c) => c.imageShas!.some((sha) => fresh.has(sha)))?.done ?? null;
  const kind = (turn.kind || '').replace('-first', '');
  const loaded = calls.findIndex((c) => c.name === 'Skill' || c.name.startsWith(MCP));
  const problems = [];
  if (!cards.length || cards.length !== turn.cards.length) problems.push('렌더 실패');
  if (shown == null) problems.push('표시 안 됨');
  if (edits.includes(kind) && save == null) problems.push('저장 없음');
  if (
    edits.includes(kind) &&
    turn.before?.length &&
    same(
      turn.before,
      turn.cards.map((c) => c.sha)
    )
  )
    problems.push('그림이 안 바뀜');
  if (turn.error) problems.push(turn.error);
  const at = { request, firstTool: calls[0]?.at ?? null, save, built, rendered, shown, agentImage };
  return {
    at,
    path,
    problems,
    rssMb: turn.memory?.rssMb ?? null,
    heapMb: turn.memory?.heapUsedMb ?? null,
    agentStale: !!images.length && agentImage == null,
    calls: calls.length,
    prevueCalls: prevue.length,
    failedCalls: calls.filter((c) => c.failed).length,
    retries: calls.filter((c, i) => c.failed && calls[i + 1]?.name === c.name).length,
    saves: saves.length,
    asked: asks(turn.answer, calls),
    preSkill: ['create', 'open', 'recover'].includes(kind) ? (loaded < 0 ? calls.length : loaded) : 0,
    showBeforePreview:
      kind === 'create'
        ? prevue.filter((c) => c.name === MCP + 'show' && c.failed && c.at < Math.min(...saves.map((s) => s.at))).length
        : 0,
    missedImage: edits.includes(kind) && save != null && agentImage == null,
    requestToShown: delta(shown, request),
    saveToShown: delta(shown, save),
    requestToImage: delta(agentImage, request),
    requestToDone: delta(turn.finished, request),
  };
}
export const layerName = (row: Data) =>
  row.layer === 'script' && (row.tool ?? 'prevue') === 'prevue' ? 'script · ' + (row.client ?? 'cli') : row.layer;
export function summary(rows: Data[]) {
  const groups = Map.groupBy(rows, (r) => JSON.stringify([layerName(r), r.kind]));
  return Array.from(groups, ([key, group]) => {
    const [layer, kind] = JSON.parse(key);
    const total = (k: string) => sum(group.map((r) => Number(r[k] || 0)));
    const line: Data = {
      layer,
      kind,
      n: group.length,
      problems: group.filter((r) => r.problems.length).length,
      steps: {},
      paths: {},
      failedTotal: total('failedCalls'),
      retryTotal: total('retries'),
    };
    for (const k of ['agentStale', 'asked', 'showBeforePreview', 'missedImage']) line[k] = total(k);
    for (const k of ['calls', 'prevueCalls', 'failedCalls', 'retries', 'preSkill'])
      line[k] = median(group.map((r) => r[k]));
    const good = group.filter((r) => !r.problems.length);
    for (const k of ['requestToShown', 'saveToShown', 'requestToImage', 'requestToDone', 'rssMb', 'heapMb']) {
      const memory = k.endsWith('Mb');
      const values = (memory ? group : good).map((r) => r[k]).filter((v) => v != null);
      line[k] = values.length
        ? { n: values.length, median: median(values), max: Math.max(...values), ...(!memory && { p90: p90(values) }) }
        : null;
    }
    const stages = ['request', 'firstTool', 'save', 'built', 'rendered', 'shown', 'agentImage'];
    stages.slice(1).forEach((b, i) => {
      const a = stages[i];
      const values = good.filter((r) => r.at[a] && r.at[b]).map((r) => r.at[b] - r.at[a]);
      line.steps[a + '→' + b] = values.length ? median(values) : null;
    });
    for (const p of [...new Set(group.map((r) => r.path ?? 'None'))].sort())
      line.paths[p] = group.filter((r) => r.path === p).length;
    return line;
  });
}

export const cardKey = (url: string) => url.split('?')[0];
export const identity = (turn: Pick<Turn, 'pixels' | 'shas'>, url: string) =>
  turn.pixels?.[url] || turn.shas[url] || url;
export function changes(turn: Turn) {
  const last = { ...turn.startShown };
  return turn.shown
    .toSorted((a, b) => a.at - b.at)
    .flatMap(({ at, url }) => {
      const card = cardKey(url),
        id = identity(turn, url);
      if (last[card] === id) return [];
      last[card] = id;
      const i = turn.saves.findLastIndex((s) => s.at <= at);
      return [{ at, card, sha: turn.shas[url] ?? null, fromSave: i < 0 ? null : i }];
    });
}
export function progress(turn: Turn, labels: Data = {}, completed?: Set<number>) {
  const { request: start, saves, calls = [], scope } = turn;
  const found = changes(turn).filter((c) => c.fromSave != null);
  const cards = turn.cards.filter((c) => c.ok && c.sha);
  const final = pictures(cards);
  const last = saves.length ? Math.max(...saves.map((s) => s.at)) : null;
  const draws = (c: Call) => [MCP + 'show', MCP + 'wait'].includes(c.name);
  const prevue = calls.filter(
    (c) =>
      c.name.startsWith(MCP) &&
      c.done &&
      last &&
      c.done >= last &&
      (!completed || (!c.failed && (!draws(c) || completed.has(c.done))))
  );
  const verified = prevue.filter((c) => c.imageShas?.some((sha) => final.has(sha)));
  const verify = (verified.length ? verified : prevue.filter(draws)).at(-1)?.done;
  const end = verify || turn.finished;
  const pause = turn.replied && turn.firstResult ? turn.replied - turn.firstResult : 0;
  const points = [start, ...found.filter((c) => end && c.at <= end).map((c) => c.at), ...(end ? [end] : [])];
  const gaps = points
    .slice(1)
    .map(
      (b, i) => b - points[i] - (turn.firstResult && points[i] <= turn.firstResult && turn.firstResult <= b ? pause : 0)
    );
  const content = found.find((c) => labels?.[c.sha]?.includes('name') && labels[c.sha].includes('price'));
  const problems = [];
  if (!saves.length) problems.push('저장 없음');
  if (!cards.length || cards.length !== turn.cards.length) problems.push('렌더 실패');
  if (turn.boardFile && !saves.some((s) => real(s.path) === real(turn.boardFile!))) problems.push('대상 미표시');
  if (cards.some((c) => !shownAt(turn.shown, turn.shas, c, start))) problems.push('표시 안 됨');
  if (turn.error) problems.push(turn.error);
  if (scope && !scope.applied) problems.push('여백 미반영');
  return {
    problems,
    changes: found.length,
    beforeLastEdit: found.filter((c) => last && c.at < last).length,
    firstChange: delta(found[0]?.at, start),
    longestStall: gaps.length ? Math.max(...gaps) : null,
    verify: delta(verify, start),
    done: delta(turn.finished, start),
    firstContent: delta(content?.at, start),
    firstWrite: delta(turn.writeStarts?.[0]?.at, start),
    firstSave: delta(saves[0]?.at, start),
    lastSave: delta(last, start),
    intervals: found.slice(1).map((c, i) => c.at - found[i].at),
    asked: !!turn.replied,
    outOfScope: !!scope?.otherLines,
    saves: saves.length,
    edits: calls.filter((c) => writers.includes(c.name)).length,
    compileFailures: (turn.log || []).filter((e) => e.text.startsWith('reload ') && e.text.includes(' COMPILE '))
      .length,
    timeline: found,
  };
}
