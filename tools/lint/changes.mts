import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename } from 'node:path';
import { commentFindings, kotlinComments, shellComments } from './comments.mts';
import type { Finding } from './findings.mts';
import { roots, oldRoots, testRoots, oldTests } from './sources.mts';
import { scriptParser, viewerComments } from './viewer.mts';

const devScripts = ['tools/dev_client.mts', 'tools/setup-offline.mts', 'tools/fixture-warmup.mts', 'tools/stop-worktree.mts', 'tools/stop-worktree.py'];
const viewer = 'src/clients/viewer';
const pathspecs = [...roots, ...oldRoots, ...testRoots, ...oldTests, viewer, 'viewer-src', ...devScripts,
  'src/mcp', 'src/clients/agent', 'src/launcher', 'plugin/bin', 'plugin/runtime', ':(exclude,glob)plugin/runtime/*/**'];

export function git(args: string[], optional = false) {
  const result = spawnSync('git', args, {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
  if (result.error) throw result.error;
  if (result.status !== 0 && !optional) throw Error(`git ${args.join(' ')} — ${result.stderr.trim()}`);
  return result.stdout;
}

function kotlin(path: string, dirs: string[]) {
  return path.endsWith('.kt') && dirs.some(dir => path.startsWith(dir));
}

export function kindOf(path: string) {
  if (kotlin(path, roots)) return 'kotlin';
  if (kotlin(path, testRoots)) return 'kotlin-test';
  if (path.startsWith(viewer + '/') && !['node_modules', 'storybook-static', 'assets'].some(d => path.startsWith(viewer + '/' + d + '/'))
      && /\.(?:tsx?|m?js|css)$/.test(path) && !path.endsWith('.d.ts')) return 'viewer';
  if (devScripts.includes(path)) return path.endsWith('.mts') ? 'typescript' : 'shell';
  if (/^src\/(?:mcp|launcher|clients\/agent)\/src\/.+\.ts$/.test(path)) return 'typescript';
  if (/^(?:src\/mcp|plugin)\/bin\/[^/]+$/.test(path) || path === 'plugin/runtime/node.sh') return 'shell';
}

type Change = {status: string; path: string; from?: string};

function changes(base: string): Change[] {
  const fields = git(['diff', '-M', '--name-status', '-z', '--no-ext-diff', base, '--', ...pathspecs]).split('\0');
  const result: Change[] = [];
  let i = 0;
  while (fields[i]) {
    const status = fields[i++];
    const from = status.startsWith('R') ? fields[i++] : undefined;
    result.push({status, from, path: fields[i++]});
  }
  return result;
}

export function renames(records: Change[]) {
  const moved = new Map<string, string>();
  const gone: string[] = [];
  const added: string[] = [];
  for (const {status, path, from} of records) {
    if (from) moved.set(path, from);
    if (status === 'D' && kotlin(path, [...roots, ...oldRoots])) gone.push(path);
    if (status === 'A' && kotlin(path, roots)) added.push(path);
  }
  const old = Map.groupBy(gone, name => basename(name));
  for (const [key, paths] of Map.groupBy(added, name => basename(name))) {
    const candidates = old.get(key);
    if (paths.length === 1 && candidates?.length === 1) moved.set(paths[0], candidates[0]);
  }
  return moved;
}

function changedLines(base: string, path: string, from?: string) {
  const lines = new Set<number>();
  const diff = git(['diff', '-M', '-U0', '--no-color', '--no-ext-diff', base, '--', ...from ? [from] : [], path]);
  for (const match of diff.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)) {
    for (let offset = 0; offset < Number(match[2] ?? 1); offset++) lines.add(Number(match[1]) + offset);
  }
  return lines;
}

export function touchedFiles(base: string) {
  const records = changes(base);
  const moved = renames(records);
  const paths = records.filter(r => ['A','M','T'].includes(r.status) || r.from && r.status !== 'R100').map(r => r.path);
  const untracked = new Set(git(['ls-files', '-z', '--others', '--exclude-standard', '--', ...pathspecs]).split('\0').filter(Boolean));
  const touched = [...new Set([...paths, ...untracked])].filter(path => kindOf(path) && existsSync(path) && statSync(path).isFile()).sort();
  return { touched, moved, untracked };
}

export async function comments(base: string) {
  const {touched, moved, untracked} = touchedFiles(base);
  const findings: Finding[] = [];
  const parse = await scriptParser();
  for (const path of touched) {
    const kind = kindOf(path);
    if (!kind || kind === 'viewer') continue;
    const text = readFileSync(path, 'utf8');
    const from = moved.get(path);
    const changed = untracked.has(path) ? new Set(text.split('\n').map((_,i) => i+1)) : changedLines(base, path, from);
    let old = git(['show', base + ':' + (from ?? path)], true);
    if (!old && path.startsWith('src/mcp/bin/')) old = git(['show', base + ':plugin/bin/' + basename(path)], true);
    const typescript = (code: string) => new Map(parse(code, path).map(c => [c.start.line, code.slice(...c.range)]));
    const scan = kind === 'shell' ? shellComments : kind === 'typescript' ? typescript : kotlinComments;
    try {
      const hits = commentFindings(path, text, changed, old, scan, kind);
      findings.push(...hits.filter(f => !path.startsWith('plugin/') || f.rule === 'comment/new'));
    } catch (error) {
      throw Error(path + ' 의 주석을 읽지 못했다 — ' + error);
    }
  }
  return findings.concat(await viewerComments(touched.filter(path => kindOf(path) === 'viewer')));
}
