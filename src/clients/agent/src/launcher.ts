import { stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { error } from './answer.ts';
import type { HttpResponse } from '@prevue/sdk';
import type { AgentInput, Command, ServerCommand } from '@prevue/sdk/agent';

export type Data = Record<string, unknown>;
export type Reply = { code: number; data: Data | null; text?: string; log?: string };
export type Target = { port: string; key?: string; explicit?: boolean };
export type Call = {
  cwd: string;
  lang: string;
  detail: boolean;
  mcp: boolean;
  by: string;
  portBase: number;
  signal?: AbortSignal;
};

export type LauncherCommand = Exclude<Command, ServerCommand | 'open'>;
export type Start = Pick<AgentInput<'show'>, 'index' | 'params'> & {
  file: string;
  name?: string;
  timeout: number;
  explicitPort?: string;
};
export type Startup =
  | { kind: 'reply'; reply: Reply }
  | { kind: 'started'; port: string; reply: Reply }
  | { kind: 'drawn'; response: HttpResponse; log?: string };

export type WireResponse = [body: string, status: string, failure: number];

export interface AgentLauncher {
  sandboxResponse(command: Command): Promise<Data | undefined>;
  discover(command: Command, input: AgentInput<Command>, port?: string): Promise<Target | Reply>;
  run(command: LauncherCommand, input: AgentInput<LauncherCommand>, target: Target): Promise<Reply>;
  checkedRequest(port: string, path: string, timeoutSeconds: number, body?: string): Promise<WireResponse>;
  unreachable(port: string): Data;
  needsStart(target: Target, file: string): Promise<boolean>;
  startFor(start: Start): Promise<Startup>;
  findPreview(directory: string, name: string): Promise<{ repo: string; file: string } | Reply | null>;
  markRecent(key: string, port: string): void;
  repoServers(key: string): Promise<{ port: number; module: string }[]>;
  openViewer(url: string, disabled: boolean): Promise<boolean>;
}

type Result = [Data | string, number];

interface Runtime {
  seats: Pick<AgentLauncher, 'checkedRequest' | 'markRecent'> & {
    status(port: string, timeout: number, selected: boolean): Promise<string>;
    repoServers(key: string): Promise<string[]>;
  };
  unreachable: AgentLauncher['unreachable'];
  run(command: LauncherCommand, given: Data, port: string, key?: string): Promise<Result>;
  startFor(request: Start, explicitPort?: string): Promise<[...Result, string | null]>;
}

interface LauncherModule<L extends Runtime> {
  Launcher: new (call: Call) => L;
  sandboxResponse: AgentLauncher['sandboxResponse'];
  discover(launcher: NoInfer<L>, command: Command, input: Data, port?: string): Promise<Target | Result>;
  repoRoot(path: string): string;
  locateModule(repo: string, file: string): [string, Data | null];
  hosts(status: string, module: string): boolean;
  findPreviewNames(repo: string, name: string): Record<string, string>;
  openBrowser: AgentLauncher['openViewer'];
}

function localReply(value: Data | string, code: number): Reply {
  if (typeof value !== 'string') return { code, data: value };
  const text = value.trimEnd();
  const last = text.lastIndexOf('\n');
  for (const start of new Set([0, last + 1])) {
    try {
      const data = JSON.parse(text.slice(start));
      if (data && typeof data === 'object' && !Array.isArray(data)) return { code, data, text: text.slice(0, start).trimEnd() };
    } catch {}
  }
  return { code, text, data: null };
}

export function bindLauncher<L extends Runtime>(api: LauncherModule<L>) {
  return (call: Call): AgentLauncher => {
    const runtime = new api.Launcher(call);
    const { seats } = runtime;
    return {
      sandboxResponse: api.sandboxResponse,
      async discover(command, input, port) {
        const selected = await api.discover(runtime, command, input, port);
        return Array.isArray(selected) ? localReply(...selected) : selected;
      },
      async run(command, given, target) {
        const [value, code] = await runtime.run(command, given, target.port, target.key);
        if (command === 'log' && typeof value === 'string') return { code, text: value, data: null };
        return localReply(value, code);
      },
      checkedRequest: seats.checkedRequest.bind(seats),
      unreachable: runtime.unreachable.bind(runtime),
      async needsStart(target, file) {
        if (!isAbsolute(file) || !(await stat(file).catch(() => null))?.isFile()) return false;
        const root = api.repoRoot(file);
        if (!root) return false;
        const [module, problem] = api.locateModule(root, file);
        if (problem) return false;
        const status = await seats.status(target.port, 2, true);
        return !!status && !api.hosts(status, module);
      },
      async startFor({ explicitPort, ...request }) {
        const [value, code, port] = await runtime.startFor(request, explicitPort);
        const reply = localReply(value, code);
        const data = reply.data;
        if (!port || data?.authenticationFailed || data?.networkBlocked) return { kind: 'reply', reply };
        const localFailure = code !== 0 && data?.ok === false && !('outcome' in data) &&
          (!('exitCode' in data) || data.preparationViewer || data.reattached);
        if (localFailure) return { kind: 'reply', reply };
        return { kind: 'drawn', response: { status: 200, body: data } };
      },
      async findPreview(directory, name) {
        const repo = api.repoRoot(directory);
        if (!repo) return null;
        const found = api.findPreviewNames(repo, name);
        const candidates = Object.keys(found);
        if (candidates.length === 1) return { repo, file: found[candidates[0]] };
        if (!candidates.length) return error(name.includes('.') ?
          "Couldn't find the source file of " + name + ' (only top-level @Preview functions are found) — show the file path instead' :
          'Not a file and not an FQN: ' + name);
        return { code: 1, data: { ok: false, candidates, error: name + ' matches several previews — use one of these FQNs: ' + candidates.join(', ') } };
      },
      markRecent: seats.markRecent.bind(seats),
      async repoServers(key) {
        return (await seats.repoServers(key)).flatMap(line => {
          const tab = line.indexOf('\t');
          if (tab <= 0) return [];
          const status = localReply(line.slice(tab + 1), 0).data;
          const module = typeof status?.module === 'string' ? status.module : '';
          return [{ port: Number(line.slice(0, tab)), module }];
        });
      },
      openViewer: api.openBrowser,
    };
  };
}
