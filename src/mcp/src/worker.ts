import { bindLauncher, runAgent, type Answer } from '@prevue/agent';
import * as launcher from '@prevue/launcher';
import type { prepare } from './tools.ts';

export type Request = ReturnType<typeof prepare>;
export type Response = { answer: Answer } | { error: string; code?: string };

async function run({ command, given, cwd }: Request): Promise<Response> {
  try {
    return { answer: await runAgent(command, given, bindLauncher(launcher), { cwd, mcp: true, detail: true }) };
  } catch (error) {
    const code = error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined;
    return { error: error instanceof Error ? error.message : String(error), code };
  }
}

process.once('message', async (request: Request) => process.send!(await run(request)));
process.send!('ready');
