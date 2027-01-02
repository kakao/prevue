import { readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Finding } from './findings.mts';

const repo = resolve(import.meta.dirname, '../..');
const viewer = join(repo, 'src/clients/viewer/lint');
export const packages = ['typescript', 'stylelint', 'eslint', 'typescript-eslint', 'postcss', 'postcss-html',
  'steiger', '@feature-sliced/filesystem', '@eslint-community/eslint-utils', 'saxes', 'jszip'];

function installed(folder: string) {
  try {
    const pkg = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
    let entry = pkg.exports?.['.'] ?? pkg.exports;
    while (entry && typeof entry === 'object') entry = entry.default || entry.import;
    const path = join(folder, entry || pkg.main || 'index.js');
    if (statSync(path, {throwIfNoEntry: false})?.isFile()) return true;
    return !entry && !!pkg.main && statSync(path + '.js', {throwIfNoEntry: false})?.isFile();
  } catch {
    return false;
  }
}

export function checkDependencies(root = repo) {
  for (const name of packages) {
    if (!installed(join(root, 'node_modules', name))) throw Error(`node_modules 에 ${name} 가 없거나 덜 받혔다 — npm ci 를 먼저 돌린다`);
  }
}

export async function checkViewer(root = '.', deps = checkDependencies): Promise<Finding[]> {
  deps();
  try {
    const { check } = await import(join(viewer, 'run.mjs'));
    return await check(resolve(root));
  } catch (error) {
    throw Error('뷰어 린트를 돌리지 못했다 — node 판이 .node-version 과 다르거나 의존이 깨졌으면 npm ci 로 다시 받는다\n' + error);
  }
}

export async function viewerComments(files: string[]): Promise<Finding[]> {
  if (!files.length) return [];
  const { check } = await import(join(viewer, 'comments.mjs'));
  return check(process.cwd(), files);
}

type Flagged = { start: {line: number}; range: [number, number] };
export async function scriptParser(): Promise<(text: string, path: string) => Flagged[]> {
  return (await import(join(viewer, 'comments.mjs'))).flagged;
}

if (import.meta.main) {
  try {
    if (process.argv.length !== 3 || process.argv[2] !== '--deps') throw Error('쓰는 법은 node tools/lint/viewer.mts --deps');
    checkDependencies();
  } catch (error) {
    console.error('검사를 못 했다: ' + (error as Error).message);
    process.exitCode = 2;
  }
}
