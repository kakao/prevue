import { object, request, type Data, type HttpResponse } from '../input.js';
import { commands, localKeys, outcomes } from './contract.js';
import { validateAgentInput, type AgentInput, type Command } from './validate.js';

export { commands as agentCommands, validateAgentInput, type AgentInput, type Command };
type Commands = typeof commands;
export type ServerCommand = {
  [C in Command]: Commands[C]['route'] extends null ? never : C
}[Command];

type Route = Commands[ServerCommand]['route'];
export type AgentRequest = Extract<Route, { method: 'GET' }> | (Extract<Route, { method: 'POST' }> & { body: Data });
export type AgentTransport = (request: AgentRequest) => Promise<HttpResponse>;
type Context = { by?: string; detail?: boolean };

export function agentRequest<C extends ServerCommand>(command: C, input: AgentInput<NoInfer<C>>, context: Context = {}): AgentRequest {
  const given: Data = validateAgentInput(command, input);
  const { route, fields } = commands[command];
  if (!route) throw new TypeError('Not a server command');
  if (route.method === 'GET') return { ...route };
  for (const key of localKeys) delete given[key];
  if (context.detail && Object.hasOwn(fields, 'detail')) given.detail = true;
  given.by = context.by ?? 'agent';
  return request(route.method, route.path, given) as AgentRequest;
}

type Action = { inputSent?: boolean | null; actionSucceeded?: boolean | null; settled?: boolean };
type Verdict<C extends ServerCommand> = { exitCode: number; ok?: boolean } &
  (Commands[C]['outcome'] extends true ? { outcome: typeof outcomes[number] } : unknown) &
  (Commands[C]['draws'] extends true ? { rendered: boolean | null; fresh: boolean | null } : unknown) &
  (C extends 'focus' | 'touch' | 'scroll' | 'type' ? Action : unknown);

export type AgentResult<C extends ServerCommand> = {
  completion: 'result';
  status: number;
  body: Verdict<C>;
} | { completion: 'failed'; status: number; body: unknown };

function flag(value: unknown) {
  return value === null || typeof value === 'boolean';
}

export async function sendAgent<C extends ServerCommand>(
  transport: AgentTransport, command: C, input: AgentInput<NoInfer<C>>, context?: Context,
): Promise<AgentResult<C>> {
  return agentResult(command, await transport(agentRequest(command, input, context)));
}

export function agentResult<C extends ServerCommand>(command: C, { status, body }: HttpResponse): AgentResult<C> {
  if ((status < 200 || status >= 300) && (!object(body) || !Object.hasOwn(body, 'exitCode'))) {
    return { completion: 'failed', status, body };
  }
  const spec = commands[command];
  if (!object(body) || !Number.isInteger(body.exitCode) ||
      ('ok' in body && typeof body.ok !== 'boolean') ||
      (spec.outcome && !outcomes.some(value => value === body.outcome)) ||
      (spec.draws && (!flag(body.rendered) || !flag(body.fresh))) ||
      ('inputSent' in body && !flag(body.inputSent)) ||
      ('actionSucceeded' in body && !flag(body.actionSucceeded)) ||
      ('settled' in body && typeof body.settled !== 'boolean')) {
    throw new TypeError('Invalid command result: ' + command);
  }
  return { completion: 'result', status, body: body as Verdict<C> };
}
