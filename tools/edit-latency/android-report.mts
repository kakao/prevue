import { type Data, type Event, blocks, callsOf, edits, layerName, lines, MCP, same, sum } from './analysis.mts';
import { median, p90 } from '../measure.mts';
import { table, heading } from './report.mts';

export function buildLog(text: string) {
  const took = /completed in ([\d.]+)(ms|s)\b/.exec(text);
  const minutes = /completed in (?:(\d+)h )?(\d+)m\b(?: ([\d.]+)s)?/.exec(text);
  const gradleMs = minutes
    ? ((+minutes[1] || 0) * 3600 + +minutes[2] * 60 + (+minutes[3] || 0)) * 1000
    : took
    ? +took[1] * (took[2] === 'ms' ? 1 : 1000)
    : null;
  const tasks = /(\d+) actionable tasks?: (.*)/.exec(text);
  const ran = [...text.matchAll(/^> Task (\S+)(?: FROM-CACHE| FAILED)?$/gm)].map((m) => m[1]);
  return {
    gradleMs,
    executed: tasks ? Number(/(\d+) executed/.exec(tasks[2])?.[1] || 0) : null,
    tasks: tasks ? +tasks[1] : null,
    ran,
    ok: text.includes('BUILD SUCCESSFUL'),
  };
}
export function readsTree(name: string, given: string, said: string) {
  if (!['Bash', 'Read', 'Grep'].includes(name) || !said.trim()) return false;
  if (/"(sourceLocation|bounds)"/.test(said)) return true;
  if (
    name !== 'Bash' ||
    said
      .trim()
      .split('\n')
      .every((l) => /^"?\/.*\.(?:png|json)"?,?$/.test(l.trim())) ||
    /"(componentTreePath|imagePath)"/.test(said)
  )
    return false;
  const outside = given.replace(/(?:--(?:format|output)|-o)[= ]\S+/g, '');
  return outside.includes('.json') && /\b(?:jq|cat|grep|rg|head|tail|sed)\b/.test(outside);
}
export function detailedCalls(events: Event[], pictures: Data) {
  const uses: Data[] = [],
    results: Data = {};
  for (const [, event] of events)
    for (const b of blocks(event)) {
      if (b.type === 'tool_use') uses.push(b);
      if (b.type === 'tool_result')
        results[b.tool_use_id] =
          typeof b.content === 'string'
            ? b.content
            : (b.content || [])
                .filter((c: Data) => c.type === 'text')
                .map((c: Data) => c.text)
                .join('\n');
    }
  return callsOf(events, pictures).map((c, i) => {
    const input = JSON.stringify(uses[i].input || {}).slice(0, 1500);
    return { ...c, input, tree: !c.failed && readsTree(c.name, input, results[uses[i].id] || '') };
  });
}
function readTrees(call: Data, commands: Data[], since: number) {
  const drawn = commands.filter((c) => Object.keys(c.trees).length && c.done <= call.done);
  const named = drawn.flatMap((c) =>
    Object.entries(c.trees)
      .filter(([p]) => call.input?.includes(p))
      .map(([, v]) => ({ c, v }))
  );
  const all = named.length ? named : drawn.slice(-1).flatMap((c) => Object.values(c.trees).map((v) => ({ c, v })));
  return all.filter(({ c }) => c.done >= since).map(({ v }) => v);
}
export function judged(row: Data) {
  const since = row.save || row.request;
  const found: { time: number; kind: string }[] = [];
  let old = false;
  const fresh = (time: number, kind: string, values: unknown[], all = false) => {
    const ref = row.reference[kind + 's'];
    if (values.length && (all ? values.every((v) => ref.includes(v)) : values.some((v) => ref.includes(v))))
      found.push({ time, kind });
    else if (!all) old = true;
  };
  if (row.layer === 'script') {
    const last = row.calls.at(-1);
    if (last?.code === 0) {
      for (const kind of ['image', 'tree']) fresh(last.done, kind, Object.values(last[kind + 's']), true);
      old = !found.length;
    }
  } else
    for (const c of row.calls) {
      if (c.done == null || c.done < since) continue;
      if (c.imageShas?.length) fresh(c.done, 'image', c.imageShas);
      if (c.tree) fresh(c.done, 'tree', readTrees(c, row.commands, since));
    }
  const first = found.sort((a, b) => a.time - b.time || a.kind.localeCompare(b.kind))[0];
  const problems: string[] = [];
  if (!row.reference.images.length) problems.push('렌더 실패');
  if (!first) problems.push(old ? '옛 결과를 받음' : '새 결과를 못 받음');
  if ([...edits, 'new-string'].includes(row.kind) && row.save == null) problems.push('저장 없음');
  if (row.reference.images.length && same(row.reference.images, row.before.images)) problems.push('그림이 안 바뀜');
  if (row.error) problems.push(row.error);
  if (row.sleptMs > 1000) problems.push('재는 동안 잠듦');
  const commands: Data[] = row.commands?.length ? row.commands : row.calls;
  const gradle = commands.flatMap((c) => (c.gradleMs == null ? [] : [c.gradleMs]));
  const diff = (a: number, b?: number) => (problems.length || a == null || b == null ? null : b - a);
  return {
    requestToResult: diff(row.request, first?.time),
    saveToResult: diff(row.save, first?.time),
    requestToSave: diff(row.request, row.save),
    requestToDone: diff(row.request, row.finished),
    saveToShown: diff(row.save, row.shown),
    evidence: first?.kind ?? null,
    kinds: [...new Set(found.map((f) => f.kind))].sort(),
    problems,
    gradle: gradle.length ? sum(gradle) : null,
    executed: gradle.length ? sum(commands.map((c) => c.executed || 0)) : null,
    reused: commands.filter((c) => 'reused' in c && c.args.includes('render')).map((c) => c.reused),
  };
}
export function prevueRow(r: Data): Data {
  const t = r.raw;
  const cards: Data[] = t.cards.filter((c: Data) => c.ok && c.sha);
  const reference = { images: cards.flatMap((c) => [c.sha, c.thumbSha].filter(Boolean)), trees: [] };
  return {
    type: 'sample',
    layer: 'agent',
    tool: 'prevue',
    condition: 'server',
    kind: r.kind,
    n: r.n,
    load: r.load,
    request: t.request,
    save: t.saves.length ? Math.max(...t.saves.map((s: Data) => s.at)) : null,
    finished: t.finished ?? null,
    calls: t.calls ?? [],
    commands: [],
    reference,
    before: same(
      t.before,
      t.cards.map((c: Data) => c.sha)
    )
      ? reference
      : { images: [], trees: [] },
    sleptMs: r.sleptMs ?? 0,
    shown: r.at.shown,
    cost: t.cost ?? null,
    error: t.error || (cards.length !== t.cards.length ? '렌더 실패' : null),
  };
}
function named(call: Data) {
  if (call.name.startsWith(MCP)) return call.name.slice(MCP.length);
  const given = call.input || '';
  const found = /\bandroid (?:(?:preview|docs|studio) [\w-]+|help|describe|build|(?=--help))/.exec(given);
  if (call.name === 'Bash' && found)
    return [
      found[0].trim(),
      ...['--daemon', '--component-tree', '--no-image', '--help'].filter((f) => given.includes(f)),
    ].join(' ');
  return call.name === 'Read' && /\.png["}]*$/.test(given) ? 'Read(png)' : call.name;
}
function middle(values: (number | null)[], scale = 1) {
  const all = values.filter((x) => x != null);
  return all.length ? Number((median(all) / scale).toPrecision(4)) : '-';
}
function spread(values: (number | null)[]) {
  const a = values.filter((x) => x != null);
  return a.length
    ? [median(a), p90(a), Math.max(...a)].map((x) => (x / 1000).toFixed(2)).join(' / ') + ` (${a.length})`
    : '-';
}
export function androidReport(paths: string[]) {
  const all = paths.flatMap(lines);
  const rows = all.flatMap((r) => (r.type === 'sample' ? [r] : r.type === 'turn' ? [prevueRow(r)] : []));
  for (const row of all)
    if (['meta', 'android-meta'].includes(row.type))
      console.log(
        '조건',
        JSON.stringify(
          Object.fromEntries(
            'commit product productSame renderer args machine load android skill'
              .split(' ')
              .filter((k) => k in row)
              .map((k) => [k, row[k]])
          )
        )
      );
  const groups = [
    ...Map.groupBy(
      rows.filter((r) => r.layer !== 'script' || r.n !== 0),
      (r) => [layerName(r), r.kind, r.tool, r.condition].join('\t')
    ),
  ]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([key, items]) => ({ key: key.split('\t'), items, seen: items.map(judged) }));
  console.log('\n초, 중앙값 / p90 / 최댓값 (표본). 문제가 난 표본은 시간에서 뺀다\n');
  heading('층|종류|도구|조건|표본|문제|저장→새 결과|요청→새 결과|저장→브라우저 표시|Gradle|실행한 작업|렌더러 재사용');
  for (const { key, seen } of groups) {
    const reused = seen.flatMap((s) => s.reused),
      good = seen.filter((s) => !s.problems.length);
    table(
      ...key,
      seen.length,
      seen.length - good.length,
      spread(seen.map((s) => s.saveToResult)),
      spread(seen.map((s) => s.requestToResult)),
      key[2] === 'android' ? '해당 없음' : spread(seen.map((s) => s.saveToShown)),
      middle(
        good.map((s) => s.gradle),
        1000
      ),
      middle(good.map((s) => s.executed)),
      reused.length ? reused.filter(Boolean).length + '/' + reused.length : '-'
    );
  }
  const agents = groups.filter((g) => g.key[0] === 'agent');
  if (agents.length) {
    console.log('');
    heading('종류|도구|요청→저장|요청→답 끝|호출|실패한 호출|거부|첫 확인 그림 / 트리|트리를 읽은 요청');
    for (const { key, seen, items } of agents)
      table(
        key[1],
        key[2],
        spread(seen.map((s) => s.requestToSave)),
        spread(seen.map((s) => s.requestToDone)),
        middle(items.map((r) => r.calls.length)),
        items.flatMap((r) => r.calls).filter((c) => c.failed).length,
        items.flatMap((r) => r.denied || []).length,
        ['image', 'tree'].map((k) => seen.filter((s) => s.evidence === k).length).join(' / '),
        items.filter((r) => r.calls.some((c: Data) => c.tree)).length
      );
    console.log('\n부른 순서(요청마다)');
    for (const { items } of agents)
      for (const r of items) console.log(`- ${r.kind} ${r.tool} ${r.n}: ${r.calls.map(named).join(' → ')}`);
  }
  for (const { items, seen } of groups)
    items.forEach((r, i) => {
      if (seen[i].problems.length)
        console.log(`문제 ${r.layer} ${r.tool} ${r.condition} ${r.kind} ${r.n}: ${seen[i].problems.join(' / ')}`);
    });
  for (const [tool, records] of Map.groupBy(
    all.filter((r) => r.type === 'cost'),
    (r) => r.tool ?? 'prevue'
  )) {
    const values = records.map((r) => r.usd);
    console.log(`모델 비용 ${tool} $${sum(values).toFixed(2)} · 바퀴 중앙값 $${median(values).toFixed(2)}`);
  }
}
