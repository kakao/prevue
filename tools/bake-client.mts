import { execFileSync } from 'node:child_process';
import { cpSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const repo = resolve(import.meta.dirname, '..');
const parts = ['bin', 'runtime', 'skills'];

function overlay(source: string, target: string) {
  mkdirSync(target, { recursive: true });
  for (const old of readdirSync(target, { withFileTypes: true })) {
    const expected = lstatSync(join(source, old.name), { throwIfNoEntry: false });
    if (old.isSymbolicLink() || !expected || old.isDirectory() !== expected.isDirectory()) {
      rmSync(join(target, old.name), { recursive: true, force: true });
    }
  }
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const from = join(source, entry.name),
      to = join(target, entry.name);
    if (entry.isDirectory()) overlay(from, to);
    else {
      rmSync(to, { force: true });
      cpSync(from, to);
    }
  }
}

export function bakeClient(output: string) {
  const version = join(output, 'VERSION');
  const existing = lstatSync(version, { throwIfNoEntry: false });
  if (existing && !existing.isFile()) throw Error('Cannot replace output version: ' + version);
  for (const part of parts) {
    const target = join(output, part);
    const stat = lstatSync(target, { throwIfNoEntry: false });
    if (stat && !stat.isDirectory()) throw Error('Cannot replace output directory: ' + target);
  }
  const legacy = join(output, 'cli');
  const old = lstatSync(legacy, { throwIfNoEntry: false });
  if (
    old &&
    !old.isSymbolicLink() &&
    !['launcher/locations.py', 'clients/cli/main.py'].some((name) =>
      lstatSync(join(legacy, name), { throwIfNoEntry: false })?.isFile(),
    )
  ) {
    throw Error('Unrecognized cli directory: ' + legacy);
  }
  const staging = mkdtempSync(join(tmpdir(), 'prevue-client-'));
  try {
    const runtime = join(staging, 'runtime');
    const mcp = join(repo, 'src/mcp');
    for (const command of ['prevue-mcp', 'prevue-mcp.cmd']) {
      cpSync(join(mcp, 'bin', command), join(staging, 'bin', command));
    }
    execFileSync(process.execPath, [join(repo, 'tools/bundle-client.mjs'), runtime], { stdio: 'inherit' });
    cpSync(join(mcp, 'bin/node.sh'), join(runtime, 'node.sh'));
    cpSync(join(mcp, 'help'), join(runtime, 'help'), { recursive: true });
    cpSync(join(repo, 'src/contract/commands.json'), join(runtime, 'contract/commands.json'));
    execFileSync('sh', [join(repo, 'tools/gen-agents.sh'), '--product', join(staging, 'skills')], { stdio: 'inherit' });
    for (const part of parts) overlay(join(staging, part), join(output, part));
    if (old) rmSync(legacy, { recursive: true });
    const source = join(repo, 'plugin/VERSION');
    if (resolve(version) !== source) cpSync(source, version);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  if (process.argv.length !== 3 || !process.argv[2] || process.argv[2].startsWith('-'))
    throw Error('usage: node tools/bake-client.mts OUTPUT');
  bakeClient(resolve(process.argv[2]));
}
