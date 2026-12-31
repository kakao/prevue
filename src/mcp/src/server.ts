import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { bindLauncher, runAgent } from '@prevue/agent';
import * as launcher from '@prevue/launcher';
import { refusal, resultOf, textResult } from './result.ts';
import { help, object, prepare, tools } from './tools.ts';

type Id = number | string;
type Data = Record<string, unknown>;
type Job = { controller: AbortController; finished: Promise<void> };
const launcherFor = bindLauncher(launcher);

function validId(id: unknown): id is Id {
  return typeof id === 'string' || typeof id === 'number' && Number.isFinite(id);
}

function initialize(params: Data) {
  const { clientInfo, protocolVersion = '2024-11-05' } = params;
  let version = '0';
  try { version = readFileSync(join(launcher.ROOT, 'VERSION'), 'utf8').trim(); } catch {}
  const skill = join(launcher.DIST, 'skills/codex/prevue/SKILL.md');
  let guide = false;
  if (object(clientInfo) && clientInfo.name === 'codex-mcp-client') {
    try { guide = statSync(skill).isFile(); } catch {}
  }
  return {
    protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'prevue', version },
    ...(guide && { instructions: "Prevue's skill is at " + skill + '. Its tools are tools.mcp__prevue__<command>; call them directly.' }),
  };
}

type Execute = (request: ReturnType<typeof prepare>, signal: AbortSignal) => ReturnType<typeof runAgent>;

const execute: Execute = async ({ command, given, cwd }, signal) => {
  let log = '';
  const answer = await runAgent(command, given, call => {
    const context = { ...call, stderr: text => { log = (log + text).slice(-8000); } } satisfies Partial<launcher.Call>;
    return launcherFor(context);
  }, { cwd, signal, mcp: true, detail: true });
  return { ...answer, log: answer.log || log };
};

async function call(params: Data, cancelled: AbortSignal, run: Execute) {
  const input = params.arguments ?? {};
  let request;
  try {
    if (params.name === 'help') return textResult(help(input));
    request = prepare(params.name, input);
  } catch (error) {
    if (error instanceof TypeError) return refusal(error.message);
    throw error;
  }
  const { command, limit, pictures, detail } = request;
  const timeout = new AbortController();
  const signal = AbortSignal.any([cancelled, timeout.signal]);
  const timer = setTimeout(() => timeout.abort(), limit * 1000);
  try {
    const answer = await run(request, signal);
    signal.throwIfAborted();
    return await resultOf(pictures, answer, detail, signal);
  } catch (error) {
    if (timeout.signal.aborted) return refusal('The ' + command + ' tool did not finish in ' + limit + ' seconds and was stopped');
    if (error instanceof Error && 'code' in error && typeof error.code === 'string' && /^E[A-Z]+$/.test(error.code)) {
      return refusal('could not run prevue: ' + error.message);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function failure(code: number, message: string) {
  return { error: { code, message } };
}

export class Server {
  private readonly running = new Map<Id, Job>();
  private readonly send: (response: Data) => void;
  private readonly run: Execute;

  constructor(send: (response: Data) => void, run: Execute = execute) {
    this.send = send;
    this.run = run;
  }

  handle(request: unknown) {
    if (!object(request)) return;
    const { id, method, params = {} } = request;
    if (!('id' in request)) {
      if (method === 'notifications/cancelled' && object(params) && validId(params.requestId)) {
        this.running.get(params.requestId)?.controller.abort();
      }
      return;
    }
    if (!validId(id)) {
      this.send({ jsonrpc: '2.0', id: null, ...failure(-32600, 'id must be a string or a number') });
      return;
    }
    const reply = (response: Data) => this.send({ jsonrpc: '2.0', id, ...response });
    if (!object(params)) return reply(failure(-32602, 'params must be an object'));
    if (this.running.has(id)) return reply(failure(-32600, 'request already in progress'));
    switch (method) {
      case 'initialize': return reply({ result: initialize(params) });
      case 'ping': return reply({ result: {} });
      case 'tools/list': return reply({ result: { tools } });
      case 'tools/call': {
        const controller = new AbortController();
        const finished = call(params, controller.signal, this.run).then(
          result => { if (!controller.signal.aborted) reply({ result }); },
          error => { if (!controller.signal.aborted) reply(failure(-32603, String(error))); },
        ).finally(() => this.running.delete(id));
        this.running.set(id, { controller, finished });
        return;
      }
      default: return reply(failure(-32601, 'Method not found'));
    }
  }

  async close() {
    const jobs = [...this.running.values()];
    for (const job of jobs) job.controller.abort();
    await Promise.all(jobs.map(job => job.finished));
  }
}
