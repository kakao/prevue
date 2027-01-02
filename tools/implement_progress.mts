import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const skills = ['plan', 'coding', 'review', 'screen', 'submit'];
const targets = ['pr_target', 'ci_target', 'approved_target'];
const sha = '(?:[a-f0-9]{40}|[a-f0-9]{64})';
type Fields = Record<string, string>;

export function initial(branch: string, head: string): Fields {
  return {
    branch,
    head,
    phase: 'implement',
    ...Object.fromEntries(skills.map((k) => [k, 'pending'])),
    ...Object.fromEntries(targets.map((k) => [k, 'none'])),
  };
}

export function template(fields: Fields) {
  return ['---', ...Object.entries(fields).map(([key, value]) => key + ': ' + value), '---'].join('\n');
}

export function parse(text: string) {
  const lines = text.split(/\r?\n/);
  const end = lines.indexOf('---', 1);
  if (lines[0] !== '---' || end < 0) throw Error('진행 기록 머리말의 경계를 확인한다.');
  const fields = initial('', '');
  const data: Fields = {};
  for (const line of lines.slice(1, end)) {
    const key = line.slice(0, line.indexOf(': '));
    const value = line.slice(key.length + 2).trim();
    if (!Object.hasOwn(fields, key) || Object.hasOwn(data, key) || !value)
      throw Error('알 수 없거나 중복 또는 빈 필드 — ' + key);
    data[key] = value;
  }
  for (const key of Object.keys(fields)) if (!data[key]) throw Error('빠진 필드 — ' + key);
  if (!new RegExp('^' + sha + '$').test(data.head) || !['implement', 'review', 'submit'].includes(data.phase))
    throw Error('head 또는 phase를 확인한다.');
  for (const key of skills) {
    if (['pending', 'running', 'done', 'failed', 'blocked'].includes(data[key])) continue;
    if (key === 'screen' && data[key] === 'unverified') continue;
    if (['review', 'screen'].includes(key) && data[key] === 'skipped') continue;
    throw Error(key + '의 상태를 확인한다.');
  }
  for (const key of targets)
    if (data[key] !== 'none' && !new RegExp('^[1-9][0-9]*@develop@' + sha + '$').test(data[key])) {
      throw Error(key + '의 PR 번호·기준·커밋을 확인한다.');
    }
  return data;
}

export function decide(data: Fields, branch: string, head: string, dirty: boolean) {
  const { phase, pr_target: target } = data;
  const result = (action: string, reason = '', candidates: string[] = [], next = phase) => ({
    action,
    reason,
    candidates,
    current_phase: phase,
    next_phase: next,
    ready: next !== phase,
  });
  const transition = (next: string) => result('transition', '', [], next);
  if (data.branch !== branch) return result('stop', '다른 브랜치의 진행 기록');
  const interrupted = skills.filter((k) => ['running', 'failed', 'blocked'].includes(data[k]));
  if (interrupted.length) return result('reconcile', interrupted.map((k) => k + '=' + data[k]).join(', '));
  if (data.head !== head || (dirty && data.coding === 'done')) return result('reconcile', '변경과 검증 범위 대조');
  for (const group of [['plan'], ['coding'], ['review', 'screen']]) {
    const pending = group.filter((k) => data[k] === 'pending');
    if (pending.length) return phase === 'implement' ? result('run', '', pending) : transition('implement');
  }
  if (phase === 'implement') return transition('review');
  if (data.submit === 'pending') return phase === 'submit' ? transition('review') : result('run', '', ['submit pr']);
  if (!target.endsWith('@' + head) || data.ci_target !== target) return result('reconcile', 'PR과 필수 CI의 대상 대조');
  if (data.approved_target !== target)
    return phase === 'submit' ? transition('review') : result('wait', '현재 PR 검토');
  return phase === 'review' ? transition('submit') : result('run', '', ['submit merge']);
}

function read(command: string, ...args: string[]) {
  return execFileSync(command, args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim();
}

export function status(branch: string, head: string, run = read) {
  const fields = 'number,url,state,headRefName,baseRefName,headRefOid,isCrossRepository,body,mergeCommit';
  const prs = JSON.parse(run('gh', 'pr', 'list', '--state', 'all', '--head', branch, '--json', fields));
  if (!Array.isArray(prs) || prs.length > 1) throw Error('PR 조회 결과를 하나로 확정할 수 없다.');
  const pr = prs[0] ?? null;
  if (prs.length) {
    if (pr.headRefName !== branch || pr.baseRefName !== 'develop' || pr.isCrossRepository !== false)
      throw Error('PR 저장소·브랜치·기준 불일치');
    if (['MERGED', 'CLOSED'].includes(pr.state)) return { action: pr.state === 'MERGED' ? 'cleanup' : 'stop', pr };
    if (pr.state !== 'OPEN') throw Error('알 수 없는 PR 상태');
  }
  const remote_head = run('git', 'ls-remote', '--heads', 'origin', 'refs/heads/' + branch).split(/\s+/)[0] || null;
  let action;
  if (remote_head === head) action = !pr ? 'create' : pr.headRefOid === head ? 'compare' : 'reconcile';
  else if (!remote_head) action = pr ? 'reconcile' : 'push';
  else {
    run('git', 'merge-base', '--is-ancestor', remote_head, head);
    action = 'push';
  }
  return { action, remote_head, pr };
}

if (import.meta.main) {
  try {
    const { values } = parseArgs({ options: { template: { type: 'boolean' }, status: { type: 'boolean' } } });
    if (values.template && values.status) throw Error('--template | --status');
    if (process.cwd() !== read('git', 'rev-parse', '--show-toplevel')) throw Error('워크트리 루트에서 실행한다.');
    const branch = read('git', 'branch', '--show-current');
    if (!branch || ['main', 'develop'].includes(branch)) throw Error('작업 브랜치에서 실행한다.');
    const head = read('git', 'rev-parse', 'HEAD');
    if (values.template) console.log(template(initial(branch, head)));
    else
      console.log(
        JSON.stringify(
          values.status
            ? status(branch, head)
            : decide(
                parse(readFileSync('agentdocs/implement/progress.md', 'utf8')),
                branch,
                head,
                !!read('git', 'status', '--porcelain'),
              ),
        ),
      );
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
