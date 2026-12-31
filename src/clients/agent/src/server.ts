import type { HttpResponse } from '@prevue/sdk';
import { agentRequest, agentResult, type AgentInput, type AgentRequest, type ServerCommand } from '@prevue/sdk/agent';
import { error } from './answer.js';
import type { AgentLauncher, Call, Reply, Target } from './launcher.js';

export function verdict(command: ServerCommand, response: HttpResponse): Reply {
  if (response.status === 401) return { code: 3, data: {
    ok: false, authenticationFailed: true, outcome: 'Blocked',
    error: 'Cannot authenticate the local preview server. Check the Prevue installation and version. Do not restart the server.',
  } };
  try {
    const result = agentResult(command, response);
    if (result.completion === 'result') return { code: result.body.exitCode, data: result.body };
    const failure = error('No command result for ' + command + ' (HTTP ' + result.status + ')');
    return { code: 1, data: { ...failure.data, status: result.status, body: result.body } };
  } catch (cause) {
    if (cause instanceof TypeError) return error(cause.message);
    throw cause;
  }
}

export function viewer(port: number | string, lang: string) {
  return 'http://127.0.0.1:' + port + '/' + (lang ? '?lang=' + lang : '');
}

async function send(launcher: AgentLauncher, port: string, request: AgentRequest, timeout: number) {
  const payload = request.method === 'POST' ? JSON.stringify(request.body) : undefined;
  const [raw, status, failure] = await launcher.checkedRequest(port, request.path, timeout, payload);
  if (failure && status !== '401') return null;
  let body: unknown;
  try { body = JSON.parse(raw); } catch { body = raw; }
  return { status: Number(status), body };
}

export async function request(
  launcher: AgentLauncher, call: Call, target: Target, command: ServerCommand, input: AgentInput<ServerCommand>,
): Promise<Reply | null> {
  const request = agentRequest(command, input, call);
  const timeout = request.method === 'POST' ? 120 + ('timeout' in input ? input.timeout ?? 0 : 0) : 5;
  const response = await send(launcher, target.port, request, timeout);
  return response && verdict(command, response);
}

export function unavailable(launcher: AgentLauncher, target: Target): Reply {
  return { code: 3, data: launcher.unreachable(target.port) };
}

export async function open(
  launcher: AgentLauncher, target: Target, lang: string, disabled: boolean,
): Promise<Reply> {
  const response = await send(launcher, target.port, agentRequest('status', {}), 2);
  if (!response) return unavailable(launcher, target);
  const status = verdict('status', response);
  if (status.code !== 0) return status;
  const url = viewer(target.port, lang);
  const opened = await launcher.openViewer(url, disabled);
  return { code: 0, data: { ok: true, viewer: url, ...(!opened && {
    opened: false, message: 'The browser could not open the viewer. Report this and stop. The address alone cannot authenticate.',
  }) } };
}
