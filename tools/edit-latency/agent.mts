import { signal } from '../measure.mts';
import { terminateGroup } from '../../src/launcher/src/posixProcess.ts';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { blocks, callsOf, digest, type Data, type Event, MCP } from './analysis.mts';
import { plugin, repo } from './runtime.mts';

const readTools = [
  'Read',
  'Glob',
  'Grep',
  'Edit',
  'Write',
  'Skill',
  'ToolSearch',
  'Bash(ls:*)',
  'Bash(grep:*)',
  'Bash(rg:*)',
  'Bash(cat:*)',
  'Bash(find:*)',
  'Bash(git diff:*)',
  'Bash(git status:*)',
  'Bash(git log:*)',
  'Bash(git show:*)',
  'Bash(git ls-files:*)',
  'Bash(git grep:*)',
];
export class Agent {
  private child;
  private events: Event[] = [];
  private ready?: () => void;
  private failure?: Error;
  private reading = new Map<string, string>();
  pictures: Data = {};
  constructor(
    model: string,
    trace: string,
    env: NodeJS.ProcessEnv,
    cwd = repo,
    tools = [MCP + '*'],
    options = ['--plugin-dir', plugin],
    extra: string[] = []
  ) {
    signal.throwIfAborted();
    this.child = spawn(
      'claude',
      [
        '-p',
        '--input-format',
        'stream-json',
        '--output-format',
        'stream-json',
        '--verbose',
        '--model',
        model,
        '--setting-sources',
        'project',
        ...options,
        '--no-session-persistence',
        '--permission-mode',
        'acceptEdits',
        '--allowedTools',
        [...readTools, ...tools].join(','),
        ...extra,
      ],
      { cwd, env, detached: true, stdio: ['pipe', 'pipe', 'inherit'] }
    );
    const failed = (e: Error) => {
      this.failure = e;
      this.ready?.();
    };
    this.child.on('error', failed);
    this.child.stdin.on('error', failed);
    this.child.on('close', () => {
      this.events.push([Date.now(), { type: 'closed' }]);
      this.ready?.();
    });
    createInterface({ input: this.child.stdout }).on('line', (line) => {
      try {
        const at = Date.now();
        appendFileSync(trace, JSON.stringify({ at, line }) + '\n');
        const event = JSON.parse(line);
        for (const b of blocks(event)) {
          if (b.type === 'tool_use' && b.name === 'Read' && b.input.file_path?.endsWith('.png'))
            this.reading.set(b.id, b.input.file_path);
          const path = this.reading.get(b.tool_use_id);
          if (b.type === 'tool_result' && path) this.pictures[b.tool_use_id] = digest(path);
        }
        this.events.push([at, event]);
        if (event.type === 'result') this.ready?.();
      } catch (error) {
        failed(error as Error);
      }
    });
  }
  calls(events: Event[]) {
    return callsOf(events, this.pictures);
  }
  async ask(content: string | Data[], timeout = 300) {
    if (this.failure) throw this.failure;
    const first = this.events.length;
    const start = Date.now();
    const done = Promise.withResolvers<void>();
    this.ready = done.resolve;
    signal.throwIfAborted();
    const cancel = () => done.resolve();
    signal.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(done.resolve, timeout * 1000);
    try {
      this.child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n');
      await done.promise;
      signal.throwIfAborted();
      if (this.failure) throw this.failure;
      return { start, events: this.events.slice(first) };
    } finally {
      signal.removeEventListener('abort', cancel);
      clearTimeout(timer);
      this.ready = undefined;
    }
  }
  async close() {
    const child = this.child;
    if (!child.pid || child.exitCode !== null || child.signalCode) return;
    const closed = once(child, 'close');
    child.stdin.end();
    const kill = (signal: NodeJS.Signals) => {
      try {
        process.kill(-child.pid!, signal);
      } catch {}
    };
    let stopping: Promise<void> | undefined;
    const cancel = () => {
      stopping ??= terminateGroup(child.pid!, 1500);
    };
    if (signal.aborted) cancel();
    else signal.addEventListener('abort', cancel, { once: true });
    const term = setTimeout(kill, 10000, 'SIGTERM');
    const hard = setTimeout(kill, 13000, 'SIGKILL');
    try {
      await closed;
    } finally {
      signal.removeEventListener('abort', cancel);
      clearTimeout(term);
      clearTimeout(hard);
      await stopping;
    }
  }
}
