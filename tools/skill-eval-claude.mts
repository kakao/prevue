import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, rmSync } from 'node:fs';
import { join, matchesGlob } from 'node:path';
import {
  bake,
  batches,
  caseNames,
  casesDir,
  load,
  loadCase,
  noShell,
  root,
  save,
  type Case,
} from './skill-eval-common.mts';
import { claudeReport } from './skill-eval-usage.mts';
import type { Data } from './skill-eval-format.mts';

export function assemble(plugin: string, connected: boolean, cases: Case[]) {
  rmSync(plugin, { recursive: true, force: true });
  const config = load(join(root, 'plugin/.claude-plugin/plugin.json'));
  if (!connected) delete config.mcpServers;
  const manifest = join(plugin, '.claude-plugin/plugin.json');
  save(manifest, config);
  bake(root, plugin, manifest);
  for (const item of cases) {
    const dest = join(plugin, 'evals', item.name);
    cpSync(item.dir, dest, { recursive: true });
    copyFileSync(noShell, join(dest, 'graders/no-shell.md'));
  }
}
export function resultCode(status: number, report: Data, cases: Case[]) {
  const runs = new Map<string, Data[]>(report.cases.map((c: Data) => [c.name, c.arms?.with]));
  if (report.partial || cases.some((c) => !runs.get(c.name)?.length)) return 2;
  if (status !== 0 && status !== 1) return status;
  return status || Number([...runs.values()].some((batch) => batch.some((attempt) => !attempt.passed)));
}
export function main(args: string[], out = join(root, 'build'), exe = 'claude') {
  const tags: string[] = [],
    extra: string[] = [];
  let filter = '*',
    budget = Number(process.env.PREVUE_EVAL_MAX_USD ?? 15);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--help' || arg === '-h') {
      console.log(
        'sh tools/skill-eval.sh [--case PATTERN] [--tag TAG ...] [--max-cost-usd USD] [claude plugin eval options]',
      );
      return 0;
    }
    if (arg === '--case') filter = args[++i];
    else if (arg.startsWith('--case=')) filter = arg.slice('--case='.length);
    else if (arg === '--max-cost-usd') budget = Number(args[++i]);
    else if (arg.startsWith('--max-cost-usd=')) budget = Number(arg.slice('--max-cost-usd='.length));
    else if (arg === '--tag') {
      if (!args[i + 1] || args[i + 1].startsWith('-')) return 2;
      while (args[i + 1] && !args[i + 1].startsWith('-')) tags.push(args[++i]);
    } else if (arg.startsWith('--tag=')) tags.push(arg.slice('--tag='.length));
    else extra.push(arg);
  }
  if (!filter || !Number.isFinite(budget)) return 2;
  const cases = caseNames([casesDir])
    .filter((name) => matchesGlob(name, filter))
    .map((name) => loadCase(name, [casesDir]))
    .filter((c) => !tags.length || tags.some((tag) => c.head.tags?.includes(tag)));
  if (!cases.length) {
    console.error('평가할 케이스가 없습니다');
    return 2;
  }
  let code = 0;
  for (const { connected, group } of batches(cases)) {
    if (budget <= 0) return 2;
    const plugin = join(out, connected ? 'eval-plugin' : 'eval-disconnected');
    assemble(plugin, connected, group);
    const result = join(plugin, 'result.json');
    const run = spawnSync(
      exe,
      [
        'plugin',
        'eval',
        plugin,
        '--scaffold',
        '--trust-plugin',
        '--no-publish',
        '--ablation',
        'none',
        '--allow-tools',
        'Bash',
        'Edit',
        'Write',
        'mcp__plugin_prevue_prevue__*',
        '--mocks',
        'off',
        '--max-cost-usd',
        String(budget),
        '--keep-temp',
        '--json',
        result,
        ...extra,
      ],
      { stdio: 'inherit' },
    );
    if (run.error) throw run.error;
    if (!existsSync(result)) return run.status || 2;
    const report = claudeReport(result, join(plugin, 'traces'));
    code = Math.max(code, resultCode(run.status ?? 2, report, group));
    if (code > 1) return code;
    if (!Number.isFinite(report.costUsd)) return 2;
    budget -= report.costUsd;
  }
  return code;
}
if (import.meta.main) process.exitCode = main(process.argv.slice(2));
