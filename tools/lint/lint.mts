import { existsSync, readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { comments, git } from './changes.mts';
import { detektFindings } from './detekt.mts';
import { applyBaseline, baselineFiles, readBaseline, strayReadmes, summary } from './findings.mts';
import { agentViolations } from './io_dependencies.mts';
import { emptyIncludes } from './seeds.mts';
import { configPath, kotlinFiles, roots, testRoots } from './sources.mts';
import { checkViewer } from './viewer.mts';

async function main() {
  const { values } = parseArgs({options: {
    base: {type: 'string', default: process.env.PREVUE_LINT_BASE ?? 'origin/develop'},
    online: {type: 'boolean', default: false},
    help: {type: 'boolean', short: 'h'},
  }});
  if (values.help) {
    console.log('sh tools/lint.sh [--base origin/develop] [--online]\n0 통과 · 1 위반 · 2 검사 실패');
    return 0;
  }
  const ref = values.base;
  process.chdir(git(['rev-parse', '--show-toplevel']).trim());
  const commit = git(['rev-parse', '--verify', '--quiet', '--end-of-options', ref + '^{commit}'], true).trim();
  if (!commit) throw Error(`기준점 ${ref} 이 없다 — git fetch origin 을 하거나 --base 로 준다`);
  const base = git(['merge-base', commit, 'HEAD']).trim();
  const paths = git(['ls-files', '-z', '--cached', '--others', '--exclude-standard']).split('\0').filter(p => p && existsSync(p));
  const config = readFileSync(configPath, 'utf8');
  const findings = [
    ...await checkViewer(),
    ...strayReadmes(paths),
    ...agentViolations(),
    ...emptyIncludes(config, kotlinFiles(roots), kotlinFiles(testRoots)),
  ];
  const baselines = baselineFiles.map(info => readBaseline(readFileSync(info.file, 'utf8'), info));
  const detekt = await detektFindings(config, values.online);
  findings.push(...baselines.reduce((all, limits) => applyBaseline(all, limits), detekt), ...await comments(base));
  for (const f of findings.sort((a,b) => a.path.localeCompare(b.path) || a.line - b.line || a.rule.localeCompare(b.rule))) {
    console.log(`${f.path}:${f.line}  ${f.rule}  ${f.advice}`);
  }
  console.log('──');
  console.log(summary(findings, ref));
  return findings.length ? 1 : 0;
}

if (import.meta.main) {
  try {
    process.exitCode = await main();
  } catch (error) {
    console.error('검사를 못 했다: ' + (error as Error).message);
    process.exitCode = 2;
  }
}
