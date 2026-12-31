import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { AgentInput, Answer, Command } from '@prevue/agent';

export const root = join(import.meta.dirname, '..');
export const baked = join(root, 'build/plugin');

export async function client(plugin?: string) {
  if (!plugin) return { agent: await import('@prevue/agent'), launcher: await import('@prevue/launcher') };
  const load = (path: string) => import(pathToFileURL(join(plugin, 'runtime', path)).href);
  const agent: typeof import('@prevue/agent') = await load('clients/agent.js');
  const launcher: typeof import('@prevue/launcher') = await load('launcher/index.js');
  return { agent, launcher };
}

type Options = { plugin?: string; port?: number; signal?: AbortSignal };
export async function execute<C extends Command>(command: C, input: AgentInput<NoInfer<C>>, options: Options = {}) {
  const { agent, launcher } = await client(options.plugin);
  return agent.runAgent(command, input, agent.bindLauncher(launcher), {
    cwd: launcher.workingDirectory(),
    signal: options.signal,
    port: options.port,
  });
}

export function emit(answer: Answer) {
  if (answer.text) console.log(answer.text);
  if (answer.data !== null) console.log(JSON.stringify(answer.data));
  return answer.code;
}

export function argv<C extends Command>(
  command: C,
  input: AgentInput<NoInfer<C>>,
  options: Omit<Options, 'signal'> = {}
) {
  return [import.meta.filename, JSON.stringify([command, input, options])];
}

if (import.meta.main) {
  const [command, input, options] = JSON.parse(process.argv[2]);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  process.once('SIGINT', cancel);
  process.once('SIGTERM', cancel);
  try {
    process.exitCode = emit(await execute(command, input, { ...options, signal: controller.signal }));
  } catch (error) {
    if (!controller.signal.aborted) throw error;
    process.exitCode = 130;
  }
}
