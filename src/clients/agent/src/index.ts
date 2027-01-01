import { stat } from 'node:fs/promises';
import { agentCommands, validateAgentInput as validate, type AgentInput, type Command, type ServerCommand } from '@prevue/sdk/agent';
import { answered, error, type Answer } from './answer.ts';
import type { AgentLauncher, Call, Reply, Target } from './launcher.ts';
import { open, request, viewer } from './server.ts';
import { show } from './show.ts';

export function validateAgentInput<C extends Command>(command: C, input: unknown): AgentInput<C> {
  return validate(command, input, process.platform === 'win32' ? 'win32' : 'posix');
}
export { bindLauncher } from './launcher.ts';
export type { AgentLauncher, Call, Reply, Target, LauncherCommand, Start, Startup } from './launcher.ts';
export type { AgentInput, Answer, Command };

export type Options = {
  cwd: string;
  env?: NodeJS.ProcessEnv;
  port?: number;
  lang?: string;
  detail?: boolean;
  mcp?: boolean;
  signal?: AbortSignal;
};

function serverCommand(command: Command): command is ServerCommand {
  return agentCommands[command].route !== null;
}

async function execute(
  launcher: AgentLauncher, call: Call, target: Target, command: Exclude<Command, 'show'>,
  given: AgentInput<Command>, disabled: boolean,
): Promise<Reply> {
  if (command === 'open') return open(launcher, target, call.lang, disabled);
  if (!serverCommand(command)) return launcher.run(command, given, target);
  const { kind, reply } = await request(launcher, call, target, command, given);
  if (kind === 'unreachable' && command === 'previews' && 'of' in given && given.of && reply.data?.server === false) {
    return { code: 3, data: { ...reply.data, error: 'No server — the composable index lives in it. Find the file that defines or previews ' +
      given.of + ' and call show with the absolute file path as target to start one' } };
  }
  if (reply.code !== 0) return reply;
  if (command === 'selection' && 'ref' in given && given.ref) {
    const ref = reply.data?.ref;
    return typeof ref === 'string' ? { code: 0, text: ref, data: null } : error('Missing selection reference');
  }
  if (command === 'status' && target.key) {
    const servers = await launcher.repoServers(target.key);
    if (servers.length > 1) return { ...reply, data: { ...reply.data,
      servers: servers.map(server => ({ ...server, viewer: viewer(server.port, call.lang) })),
    } };
  }
  return reply;
}

export async function runAgent<C extends Command>(
  command: C, input: AgentInput<NoInfer<C>>, launcherFor: (call: Call) => AgentLauncher, options: Options,
): Promise<Answer> {
  const given = validateAgentInput(command, input);
  if ('project' in given && given.project) {
    const directory = await stat(given.project).catch(() => null);
    if (!directory?.isDirectory()) throw new TypeError('project must be the absolute path of an existing directory');
  }
  const { env = process.env, cwd, signal } = options;
  const inherited = env.PREVUE_LANG ?? '';
  const lang = given.lang || options.lang || (/^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$/.test(inherited) ? inherited : '');
  const finish = (reply: Reply) => answered(command, reply, lang);
  const base = env.PREVUE_PORT_BASE || '8791';
  if (!/^[1-9][0-9]*$/.test(base) || Number(base) > 65535) return finish(error('PREVUE_PORT_BASE takes a port number', 2));
  const port = options.port ?? (env.PREVUE_PORT ? Number(env.PREVUE_PORT) : undefined);
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) {
    return finish(error('PREVUE_PORT takes a port number', 2));
  }
  const call = {
    cwd, lang, signal, by: env.PREVUE_BY || 'agent', portBase: Number(base), mcp: !!options.mcp,
    detail: !!(('detail' in given && given.detail) || options.detail || env.PREVUE_DETAIL === '1'),
  };
  try {
    signal?.throwIfAborted();
    const launcher = launcherFor(call);
    const blocked = await launcher.sandboxResponse(command);
    if (blocked) return finish({ code: 1, data: blocked });
    signal?.throwIfAborted();
    const target = await launcher.discover(command, given, port?.toString());
    if ('code' in target) return finish(target);
    signal?.throwIfAborted();
    if (command === 'show') return await show(launcher, call, target, given as AgentInput<'show'>);
    return finish(await execute(launcher, call, target, command, given, env.NO_OPEN === '1'));
  } catch (cause) {
    if (cause instanceof Error && 'response' in cause && cause.response && typeof cause.response === 'object' &&
        'authenticationFailed' in cause.response && cause.response.authenticationFailed === true) {
      return finish({ code: 3, data: { ...cause.response } });
    }
    throw cause;
  }
}
