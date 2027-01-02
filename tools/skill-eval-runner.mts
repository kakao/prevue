import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  batches,
  caseNames,
  casesDir,
  exitCode,
  grade,
  harness,
  judgePrompt,
  load,
  loadCase,
  read,
  regrade,
  root,
  save,
  summary,
  verdict,
  type Case,
  type Grade,
  type Grader,
  type Run,
  type Trace,
} from './skill-eval-common.mts';
import type { Data } from './skill-eval-format.mts';

export type Options = {
  model?: string;
  effort?: string;
  keep: boolean;
  usage: boolean;
  runs: number;
  jobs: number;
  source: string;
};
export type Turn = { workspace: string; logdir: string; item: Case; timeout: number; options: Options };
type Agent = {
  name: 'codex' | 'agy';
  out: string;
  clean?: () => void;
  prepare: () => void | Promise<void>;
  finish?: () => void;
  assemble: (source: string, connected: boolean) => void;
  command: (turn: Turn) => string[];
  parse: (stdout: string, base: string, options: Options) => Trace;
  check: (trace: Trace, rc: number, stderr: string, expired?: number) => void;
  judge: (prompt: string, cwd: string, options: Options) => Promise<Data>;
};
export function cause(stderr: string) {
  const lines = stderr
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  return (lines.filter((s) => /^error:/i.test(s)).at(-1) || lines.at(-1) || 'stderr 없음').slice(0, 200);
}
export async function capture([command, ...args]: string[], timeout: number, cwd?: string, env = process.env) {
  return await new Promise<{ stdout: string; stderr: string; rc: number; expired: boolean }>((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: timeout * 1000,
      killSignal: 'SIGKILL',
    });
    let stdout = '',
      stderr = '';
    child.stdout.setEncoding('utf8').on('data', (s) => {
      stdout += s;
    });
    child.stderr.setEncoding('utf8').on('data', (s) => {
      stderr += s;
    });
    child.on('error', reject);
    child.on('exit', () => {
      if (child.killed) {
        child.stdout.destroy();
        child.stderr.destroy();
      }
    });
    child.on('close', (rc) => resolve({ stdout, stderr, rc: rc ?? -1, expired: child.killed }));
  });
}
export async function judgeRun(cmd: string[], timeout: number, cwd?: string) {
  const result = await capture(cmd, timeout, cwd);
  if (result.expired) throw Error('시간 초과(' + timeout + '초)');
  if (result.rc !== 0) throw Error('종료 코드 ' + result.rc + ': ' + cause(result.stderr));
  return result;
}
export async function judged(grader: Grader, ask: (dir: string) => Promise<Data>): Promise<Grade> {
  const errors: string[] = [];
  for (let i = 0; i < 2; i++) {
    const dir = mkdtempSync(join(tmpdir(), 'prevue-eval-judge-'));
    try {
      const answer = await ask(dir);
      if (typeof answer?.pass !== 'boolean') throw Error('판정 모양이 아니다: ' + String(answer).slice(0, 100));
      return {
        grader: grader.name,
        pass: answer.pass,
        why: String(answer.reason || '').slice(0, 200),
        ...(errors.length ? { retried: errors[0] } : {}),
      };
    } catch (e) {
      errors.push((e as Error).message);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  return { grader: grader.name, pass: false, harness: true, why: '판정 실패: ' + errors.join(' · 재시도: ') };
}
async function runOne(agent: Agent, item: Case, i: number, options: Options, tag: string) {
  const rdir = join(agent.out, 'runs', item.name);
  mkdirSync(rdir, { recursive: true });
  const base = join(rdir, tag);
  const workspace = mkdtempSync(join(tmpdir(), 'prevue-eval-' + item.name + '-'));
  const logdir = mkdtempSync(join(tmpdir(), 'prevue-eval-log-'));
  try {
    execFileSync('bash', [join(item.dir, 'scaffold.sh')], { cwd: workspace, stdio: 'ignore' });
    execFileSync('git', ['init', '-q'], { cwd: workspace });
    const env = { ...process.env };
    for (const key of Object.keys(env))
      if (key.startsWith('CODEX_SANDBOX') || (agent.name === 'agy' && key === 'ANTIGRAVITY_AGENT')) delete env[key];
    const log = join(logdir, 'prevue.log');
    Object.assign(env, item.head.env ?? {}, { EVAL_PREVUE_LOG: log, TMPDIR: logdir });
    const timeout = Number(item.head.timeout_seconds || 300);
    const cmd = agent.command({ workspace, logdir, item, timeout, options });
    const start = performance.now();
    const { stdout, stderr, rc, expired } = await capture(
      cmd,
      timeout + (agent.name === 'agy' ? 60 : 0),
      agent.name === 'agy' ? workspace : undefined,
      env,
    );
    const seconds = Math.round((performance.now() - start) / 100) / 10;
    writeFileSync(base + '.jsonl', stdout);
    writeFileSync(base + '.stderr', expired ? 'TIMEOUT' : stderr);
    if (existsSync(log)) copyFileSync(log, base + '.prevue.log');
    const trace = agent.parse(stdout, base, options);
    trace.prevue_log = existsSync(log) ? read(log) : '';
    agent.check(trace, rc, stderr, expired ? timeout : undefined);
    Object.assign(trace, { workspace, seconds, rc });
    const grades: Grade[] = [];
    for (const g of item.graders) {
      grades.push(grade(g, trace) ?? (await judged(g, (dir) => agent.judge(judgePrompt(g, trace), dir, options))));
    }
    return verdict(item.name, i, trace, grades);
  } finally {
    rmSync(logdir, { recursive: true, force: true });
    if (!options.keep) rmSync(workspace, { recursive: true, force: true });
  }
}
export async function retry(name: string, i: number, run: (tag: string) => Promise<Run>) {
  const errors: string[] = [];
  for (const tag of [String(i), i + '.retry']) {
    try {
      const result = await run(tag);
      return errors.length ? { ...result, retried: errors[0] } : result;
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  return harness(name, i, errors.join(' · 재시도: '));
}
async function runAll(agent: Agent, cases: Case[], options: Options) {
  const pending = cases
    .flatMap((item) => Array.from({ length: options.runs }, (_, index) => ({ item, i: index + 1 })))
    .values();
  const results: Run[] = [];
  async function worker() {
    for (const { item, i } of pending) {
      const r = await retry(item.name, i, (tag) => runOne(agent, item, i, options, tag));
      results.push(r);
      const retried = [r, ...r.grades].map((g) => g.retried).filter(Boolean);
      console.log(
        r.case + ' #' + i,
        r.pass ? 'PASS' : r.harness ? 'HARNESS' : 'FAIL',
        Math.round(r.trace.seconds ?? 0) + 's',
        r.grades.map((g) => g.grader + '=' + (g.pass ? 'ok' : g.harness ? '하네스' : 'X')).join(' '),
        retried.length ? '(재시도함: ' + retried.join(' / ') + ')' : '',
      );
    }
  }
  await Promise.all(Array.from({ length: Math.min(cases.length * options.runs, options.jobs) }, worker));
  return results.sort((a, b) => a.case.localeCompare(b.case) || a.run - b.run);
}
export async function run(agent: Agent, args = process.argv.slice(2)) {
  const codex = agent.name === 'codex';
  const dirs = [casesDir, join(root, 'tests/evals', agent.name + '-cases')];
  const prefix = 'PREVUE_EVAL_' + agent.name.toUpperCase() + '_';
  let values;
  try {
    values = parseArgs({
      args,
      options: {
        case: { type: 'string', multiple: true },
        model: { type: 'string' },
        effort: { type: 'string' },
        jobs: { type: 'string' },
        runs: { type: 'string' },
        keep: { type: 'boolean' },
        regrade: { type: 'string' },
        'skills-from': { type: 'string' },
        help: { type: 'boolean', short: 'h' },
        ...(codex ? ({ clean: { type: 'boolean' }, usage: { type: 'boolean' } } as const) : {}),
      },
    }).values;
  } catch (e) {
    console.error((e as Error).message);
    return 2;
  }
  if (values.help) {
    console.log(
      'node tools/skill-eval-' +
        agent.name +
        '.mts [--case NAME] [--runs N] [--jobs N] [--model MODEL] [--effort LEVEL] [--keep] [--skills-from CHECKOUT] [--regrade REPORT]' +
        (codex ? ' [--usage] [--clean]' : ''),
    );
    return 0;
  }
  const options: Options = {
    model: values.model ?? process.env[prefix + 'MODEL'] ?? (codex ? 'gpt-6-sol' : undefined),
    effort: values.effort ?? process.env[prefix + 'EFFORT'] ?? (codex ? 'high' : undefined),
    keep: !!values.keep,
    usage: !!values.usage,
    runs: Number(values.runs ?? 3),
    jobs: Number(values.jobs ?? 3),
    source: resolve(values['skills-from'] ?? root),
  };
  if (![options.jobs, options.runs].every((n) => Number.isSafeInteger(n) && n > 0)) return 2;
  try {
    if (values.clean && agent.clean) {
      agent.clean();
      return 0;
    }
    if (values.regrade) {
      const results = regrade(load(values.regrade), dirs, codex);
      console.log(summary(results));
      return exitCode(results);
    }
    const cases = (values.case ?? caseNames(dirs)).map((name) => loadCase(name, dirs));
    mkdirSync(agent.out, { recursive: true });
    await agent.prepare();
    for (const item of cases) rmSync(join(agent.out, 'runs', item.name), { recursive: true, force: true });
    const results: Run[] = [];
    for (const { connected, group } of batches(cases)) {
      agent.assemble(options.source, connected);
      results.push(...(await runAll(agent, group, options)));
    }
    save(join(agent.out, 'report.json'), results);
    console.log(summary(results));
    agent.finish?.();
    return exitCode(results);
  } catch (error) {
    console.error(error);
    return 3;
  }
}
