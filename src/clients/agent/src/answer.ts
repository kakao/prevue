import { isAbsolute } from 'node:path';
import { agentCommands, type AgentInput, type Command } from '@prevue/sdk/agent';
import type { Data, Reply } from './launcher.ts';

export type Answer = Required<Reply>;
export type NamedPreview = Pick<AgentInput<'show'>, 'index' | 'params'> & {
  name: string; repo: string; file: string;
};

export function error(message: string, code = 1): Reply {
  return { code, data: { ok: false, error: message } };
}

function object(value: unknown): value is Data {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function outcome(data: Data, code: number) {
  if (data.outcome) return data.outcome;
  if (data.needsEscalation) return 'NeedsEscalation';
  if (data.need === 'choose' || (object(data.nextCall) && data.nextCall.choose)) return 'NeedsChoice';
  if (data.ask) return 'NeedsApproval';
  if (data.tell || data.networkBlocked) return 'Blocked';
  if (code === 3) return 'NoServer';
  return code === 0 && data.ok !== false ? 'Done' : 'Failed';
}

function addressed(slot: Data, repo: unknown, lang: string, preview?: NamedPreview) {
  const tool = slot.tool;
  if (typeof tool !== 'string' || !Object.hasOwn(agentCommands, tool) || !object(slot.arguments)) return slot;
  const args = { ...slot.arguments };
  if (preview) {
    const { name, file, repo, ...card } = preview;
    if (tool === 'warmup') args.target = name;
    else if (args.target === file || args.file === file) {
      return { tool: 'show', arguments: { target: name, project: repo, ...card, ...(lang && { lang }) } };
    }
  }
  const { fields } = agentCommands[tool as Command];
  const located = Object.entries(fields).some(([key, field]) => {
    const value = args[key];
    if (key === 'project') return false;
    if (field.kind === 'files') return Array.isArray(value) && value.length > 0;
    return (field.kind === 'path' || field.kind === 'target') && typeof value === 'string' && isAbsolute(value);
  });
  if (!('project' in fields) || located) delete args.project;
  else if (repo) args.project ??= repo;
  if (lang) args.lang = lang;
  return { ...slot, arguments: args };
}

function follow(data: Data, lang: string, preview?: NamedPreview) {
  const copy = { ...data };
  for (const key of ['nextCall', 'thenCall']) {
    const slot = data[key];
    if (object(slot)) copy[key] = addressed(slot, data.repo, lang, preview);
  }
  return copy;
}

export function answered(command: Command, reply: Reply, lang: string, preview?: NamedPreview): Answer {
  const { code, text = '', log = '' } = reply;
  if (!reply.data) return { code, text, log, data: null };
  const data = follow(reply.data, lang, preview);
  if (object(data.lastRun)) data.lastRun = follow(data.lastRun, lang, preview);
  const spec = agentCommands[command];
  const head: Data = {};
  if ('ok' in data) head.ok = data.ok;
  if (spec.outcome) head.outcome = outcome(data, code);
  head.exitCode = code;
  if (spec.draws) {
    head.rendered = data.rendered ?? null;
    head.fresh = data.fresh ?? null;
  }
  delete data.exitCode;
  const tail: Data = {};
  if ('cards' in data) {
    tail.cards = data.cards;
    delete data.cards;
  }
  return { code, text, log, data: { ...head, ...data, ...tail } };
}
