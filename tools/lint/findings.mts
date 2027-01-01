export type Finding = { path: string; line: number; rule: string; advice: string };
export type ReportEntry = Finding & { source: string };

export const baselined: Record<string, string> = {
  'ForbiddenMethodCall/clock': 'clock/direct-read',
  'ForbiddenMethodCall/test-sleep': 'test/sleep',
  'ForbiddenMethodCall/blocking': 'coroutine/run-blocking',
};
export const names: Record<string, string> = { MeaninglessName: 'name/meaningless' };
export const baselineFiles = [
  { file: 'tools/lint/clock-sleep-baseline.txt', rules: Object.values(baselined) },
  { file: 'tools/lint/name-baseline.txt', rules: Object.values(names) },
];

export function readBaseline(text: string, {file, rules} = baselineFiles[0]) {
  const limits = new Map<string, {path: string; line: number; rule: string; count: number}>();
  for (const [index, raw] of text.split('\n').entries()) {
    if (/^\s*(?:#|$)/.test(raw)) continue;
    const [path, rule, count, extra] = raw.trim().split(/\s+/);
    const line = index + 1;
    if (extra || !rules.includes(rule) || !/^\d+$/.test(count) || Number(count) < 1 || !Number.isSafeInteger(Number(count))) {
      throw Error(`${file}:${line} 를 못 읽는다 — ${rules.join('|')} 기준선은 경로, 규칙, 1 이상의 개수로 쓴다`);
    }
    const key = path + ' ' + rule;
    if (limits.has(key)) throw Error(`${file}:${line} — ${key} 가 두 번 있다`);
    limits.set(key, {path, rule, line, count: Number(count)});
  }
  return {limits, file, rules};
}

export function applyBaseline(found: Finding[], {limits, file, rules}: ReturnType<typeof readBaseline>) {
  const out = found.filter(f => !rules.includes(f.rule));
  const groups = Map.groupBy(found.filter(f => rules.includes(f.rule)), f => f.path + ' ' + f.rule);
  for (const [key, group] of groups) {
    const allowed = limits.get(key)?.count ?? 0;
    if (group.length > allowed) {
      for (const f of group) out.push({ ...f, advice: `${f.advice} (기준선 ${allowed}곳, 지금 ${group.length}곳)` });
    }
  }
  for (const [key, {path, rule, line, count}] of limits) {
    const n = groups.get(key)?.length ?? 0;
    if (n < count) out.push({path: file, line, rule, advice: `기준선보다 줄었다 — ${path} 를 ${n} 로 고친다(0 이면 줄을 지운다)`});
  }
  return out;
}

export function strayReadmes(paths: string[]): Finding[] {
  return paths.filter(path => /(?:^|\/)README[^/]*\.md/i.test(path)
    && !/^(?:README(?:\.ko)?|fixtures\/[^/]+\/README)\.md$/.test(path)).sort().map(path => ({
    path, line: 1, rule: 'doc/readme',
    advice: '개발용 README는 두지 않는다 — 규칙은 dev-skills-src/coding.md에, 사용법은 스크립트 머리말에, 선택한 제약과 이유는 결정 기록에 남긴다',
  }));
}

export function summary(findings: Finding[], base: string) {
  const order = ['kotlin', 'name', 'metric', 'dead', 'layer', 'clock', 'coroutine', 'test', 'comment', 'viewer', 'doc'];
  const rank = (name: string) => order.includes(name) ? order.indexOf(name) : order.length;
  const groups = Map.groupBy(findings, f => f.rule.split('/')[0]);
  const parts = [...groups].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b))
    .map(([name, items]) => name + ' ' + items.length).join(' · ');
  return `위반 ${findings.length}${parts ? ' (' + parts + ')' : ''} (기준 ${base})`;
}
