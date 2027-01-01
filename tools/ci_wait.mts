import { spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

type Review = { state: string; submittedAt?: string; author?: { login: string }; commit?: { oid: string } };
type View = {
  state: string;
  headRefOid: string;
  headRefName: string;
  baseRefName: string;
  mergeable: string;
  reviews?: Review[];
};
type Job = { name: string; databaseId: number; conclusion: string; steps?: { name: string; conclusion: string }[] };
type Check = { name: string; link: string; bucket: string };
type Result = { status: number | null; stdout: string; stderr: string };
const required = 'CI result';
const messages: Record<number, string> = {
  5: 'approve — 현재 head 의 필수 CI와 승인을 확인했다.',
  6: '머지됨',
  7: '닫힘 — 머지되지 않고 닫혔다.',
  8: '변경 요청 — 리뷰를 읽고 구현으로 돌아간다.',
};
class Conflict extends Error {}
class Mismatch extends Error {}

export function verdict(view: View) {
  if (view.state === 'MERGED') return 6;
  if (view.state === 'CLOSED') return 7;
  if (view.state !== 'OPEN' || !view.headRefOid) throw Error('PR 상태를 확인하지 못했다.');
  const latest = new Map<string | undefined, Review>();
  for (const review of (view.reviews ?? []).toSorted((a, b) =>
    (a.submittedAt ?? '').localeCompare(b.submittedAt ?? ''),
  )) {
    if (['APPROVED', 'CHANGES_REQUESTED'].includes(review.state)) latest.set(review.author?.login, review);
  }
  const reviews = [...latest.values()];
  if (reviews.some((r) => r.state === 'CHANGES_REQUESTED')) return 8;
  if (reviews.some((r) => r.state === 'APPROVED' && r.commit?.oid === view.headRefOid)) return 5;
}

function execute(command: string, ...args: string[]): Result {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 });
  if (result.error) throw result.error;
  return result;
}

export function excerpt(log: string) {
  const lines = log
    .trimEnd()
    .split(/\r?\n/)
    .map((line) => line.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z /, ''));
  const first = lines.findIndex((line) => line.startsWith('##[error]'));
  const end = first < 0 ? lines.length : first + 1;
  return lines.slice(Math.max(0, end - 40), end).join('\n');
}

export function causes(all: Job[]) {
  const jobs = all.filter((job) => job.name !== required);
  const broken = jobs.filter(
    (job) =>
      job.conclusion === 'failure' ||
      job.steps?.find((step) => step.conclusion && !['success', 'skipped'].includes(step.conclusion))?.conclusion ===
        'failure',
  );
  return broken.length ? broken : all.filter((job) => job.conclusion === 'failure');
}

type Options = { pr: string; timeout: number; poll: number; check?: string; until?: boolean };

export async function wait(
  { pr, timeout, poll, check, until }: Options,
  run = execute,
  pause: (ms: number) => Promise<void> = sleep,
  print = console.log,
) {
  async function gh(args: string[], allowFailure = false): Promise<string> {
    for (let attempt = 0; ; attempt++) {
      const result = run('gh', ...args);
      if (result.status === 0) return result.stdout;
      if (!/API rate limit exceeded|secondary rate limit/i.test(result.stderr)) {
        if (allowFailure) return result.stdout;
        throw Error('gh ' + args.join(' ') + ' — 종료 ' + result.status + ': ' + result.stderr.trim());
      }
      if (attempt === 3) throw Error('API 한도 — ' + result.stderr.trim());
      const limit = run('gh', 'api', 'rate_limit');
      let resources: Record<string, { remaining: number; reset: number }> = {};
      try {
        resources = JSON.parse(limit.stdout).resources;
      } catch {}
      const spent = ['core', 'graphql'].filter((k) => resources?.[k]?.remaining === 0);
      const reset = Math.max(...spent.map((k) => resources[k].reset)) * 1000;
      const delay = spent.length ? Math.max(0, reset - Date.now()) : 60000;
      print(
        'API 한도 — ' +
          (spent.length ? spent.join(', ') + ' 재설정 ' + new Date(reset).toLocaleTimeString() : '2차 한도') +
          ' (' +
          Math.ceil(delay / 1000) +
          '초 뒤)',
      );
      await pause(delay && spent.length ? delay + 5000 : delay);
    }
  }
  const json = async <T,>(...args: string[]): Promise<T> => JSON.parse(await gh(args));
  const view = (fields: string) => json<View>('pr', 'view', pr, '--json', fields);
  async function state() {
    let conflicts = 0,
      unknown = 0;
    while (true) {
      const info = await view('state,mergeable,headRefOid,headRefName');
      if (info.state !== 'OPEN') throw Error('PR #' + pr + ' 이 열려 있지 않다(' + info.state + ')');
      if (info.mergeable === 'CONFLICTING') {
        if (++conflicts >= 4) throw new Conflict();
      } else if (info.mergeable === 'UNKNOWN') {
        conflicts = 0;
        if (++unknown >= 10) return info;
      } else return info;
      await pause(poll);
    }
  }
  async function settled() {
    for (let attempt = 1; ; attempt++) {
      const { headRefName: name, headRefOid: head } = await state();
      const remote = (
        await gh([
          'api',
          '--jq',
          '.object.sha',
          'repos/{owner}/{repo}/git/ref/heads/' + name.split('/').map(encodeURIComponent).join('/'),
        ])
      ).trim();
      const branch = run('git', 'symbolic-ref', '--short', '-q', 'HEAD');
      const local = branch.stdout.trim() === name ? run('git', 'rev-parse', 'HEAD').stdout.trim() : head;
      if (head && head === remote && head === local) return head;
      if (attempt === 8)
        throw new Mismatch(
          '헤드 불일치 — PR #' +
            pr +
            ' head ' +
            head +
            ' · 브랜치 ' +
            remote +
            ' · 로컬 ' +
            local +
            (remote !== head ? ' — 빈 커밋을 밀어 PR head 를 맞춘다.' : ' — 밀지 않았으면 밀고 다시 기다린다.'),
        );
      await pause(poll);
    }
  }
  async function requiredCheck() {
    const out = await gh(['pr', 'checks', pr, '--json', 'name,bucket,link'], true);
    const checks: Check[] = out.trim() ? JSON.parse(out) : [];
    return checks.find((c) => c.name === required);
  }
  async function failure(id: string) {
    const report = await json<{ attempt: number; url: string; jobs: Job[] }>(
      'run',
      'view',
      id,
      '--json',
      'attempt,url,jobs',
    );
    print('CI 실패 — run ' + id + ' attempt ' + report.attempt + ' · ' + report.url);
    const broken = causes(report.jobs);
    for (const job of broken) {
      const steps = job.steps?.filter((s) => s.conclusion === 'failure').map((s) => s.name);
      print('## ' + job.name + ' — 실패 스텝: ' + (steps?.join(', ') || '(모름)'));
      const log = await gh(
        ['api', '--allow-escape-sequences', 'repos/{owner}/{repo}/actions/jobs/' + job.databaseId + '/logs'],
        true,
      );
      print(log ? excerpt(log) : '(로그를 못 읽었다)');
    }
    const cancelled = report.jobs.filter(
      (j) => j.name !== required && j.conclusion === 'cancelled' && !broken.includes(j),
    );
    if (cancelled.length) print('취소만 당함: ' + cancelled.map((j) => j.name).join(', '));
    return 1;
  }
  function same(expected: string | undefined, actual: string) {
    if (expected !== undefined && expected !== actual)
      throw new Mismatch('승인 대상 변경 — ' + expected + ' → ' + actual);
  }
  async function ci(expected?: string): Promise<number> {
    while (true) {
      const head = await settled();
      same(expected, head);
      let deadline = performance.now() + timeout;
      let id;
      while (!id) {
        const runs = await json<{ databaseId: number }[]>(
          'run',
          'list',
          '--commit',
          head,
          '--event',
          'pull_request',
          '--workflow',
          'ci.yml',
          '--limit',
          '1',
          '--json',
          'databaseId',
        );
        if (runs.length) {
          id = String(runs[0].databaseId);
          break;
        }
        await state();
        if (performance.now() >= deadline) {
          print('run 없음 — head ' + head + ' 의 ci.yml run 이 생기지 않았다.');
          return 3;
        }
        await pause(poll);
      }
      print('기다림 — head ' + head + ' · run ' + id);
      while ((await json<{ status: string }>('run', 'view', id, '--json', 'status')).status !== 'completed') {
        await state();
        await pause(poll);
      }
      deadline = performance.now() + timeout;
      while ((await view('headRefOid')).headRefOid === head) {
        const result = await requiredCheck();
        if (result?.bucket && result.bucket !== 'pending') {
          if ((await settled()) !== head) break;
          if (result.bucket !== 'pass') return failure(id);
          print('초록 — ' + required + ' 통과 · head ' + head + ' · run ' + id + ' · ' + result.link);
          return 0;
        }
        if (performance.now() >= deadline) throw Error('run ' + id + ' 은 끝났지만 CI result 판정이 아직 없다');
        await pause(poll);
      }
      print('head 가 바뀌었다 — 새 head 의 run 을 다시 기다린다.');
    }
  }
  async function review() {
    const info = await view('state,mergeable,headRefOid,baseRefName,reviews');
    if (info.baseRefName !== 'develop') throw new Mismatch('승인 대상 변경 — PR #' + pr + ' 기준이 develop이 아니다.');
    return info;
  }
  try {
    if (!until && check === undefined) return await ci();
    const initial = await review();
    const head = check ?? initial.headRefOid;
    let checked = check !== undefined;
    let conflicts = 0;
    for (let info = initial; ; info = await review()) {
      const code = verdict(info);
      if (code === 6 || code === 7) {
        print(messages[code]);
        return code;
      }
      same(head, info.headRefOid);
      if (checked) {
        if (
          code === 8 ||
          (code === 5 && info.mergeable !== 'CONFLICTING' && (await requiredCheck())?.bucket === 'pass')
        ) {
          print(messages[code], head);
          return code;
        }
        if (check !== undefined) {
          print('승인과 필수 CI를 다시 확인한다.');
          return 10;
        }
        conflicts = info.mergeable === 'CONFLICTING' ? conflicts + 1 : 0;
        if (conflicts >= 4) throw new Conflict();
        if (code !== 5 || conflicts) {
          await pause(poll);
          continue;
        }
      }
      const result = await ci(head);
      if (result) return result;
      checked = true;
      print('머지 · approve 를 기다린다');
    }
  } catch (error) {
    if (error instanceof Conflict) {
      print('충돌 — PR #' + pr + ' 이 develop 과 충돌(CONFLICTING)해 CI 가 뜨지 않는다.');
      return 2;
    }
    if (error instanceof Mismatch) {
      print(error.message);
      return 9;
    }
    print('도구 오류 — ' + (error as Error).message);
    return 4;
  }
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      'until-approved': { type: 'boolean' },
      'check-approved': { type: 'string' },
      'appear-timeout': { type: 'string' },
      poll: { type: 'string' },
    },
  });
  const check = values['check-approved'],
    until = values['until-approved'];
  const timeout = Number(values['appear-timeout'] ?? 600) * 1000,
    poll = Number(values.poll ?? 15) * 1000;
  if (
    positionals.length !== 1 ||
    !/^[1-9]\d*$/.test(positionals[0]) ||
    (check !== undefined && (until || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(check))) ||
    ![poll, timeout].every((n) => Number.isFinite(n) && n >= 0)
  )
    throw Error('usage: node tools/ci_wait.mts PR [--check-approved SHA | --until-approved]');
  process.exitCode = await wait({ pr: positionals[0], timeout, poll, check, until });
}
