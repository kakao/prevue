import { stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import type { AgentInput } from '@prevue/sdk/agent';
import { answered, type Answer, type NamedPreview } from './answer.ts';
import type { AgentLauncher, Call, Data, Reply, Target } from './launcher.ts';
import { request, verdict, viewer } from './server.ts';

type Show = AgentInput<'show'>;

async function shown(launcher: AgentLauncher, target: Target, lang: string, reply: Reply, startup?: Reply) {
  const data = { ...reply.data };
  if (data.tab) launcher.markRecent(target.key ?? '', target.port);
  if (data.tab || (startup && data.ok === false)) data.viewer = viewer(target.port, lang);
  if (startup) {
    data.started = true;
    if (startup.data?.opened === false) data.opened = false;
  }
  return { ...reply, data, log: startup?.log };
}

async function startAndShow(
  launcher: AgentLauncher, call: Call, target: Target, given: Show, preview?: NamedPreview,
): Promise<Reply> {
  const { index, params } = given;
  const startup = await launcher.startFor({
    file: preview?.file ?? given.target, name: preview?.name, timeout: given.timeout!,
    explicitPort: target.explicit ? target.port : undefined, index, params,
  });
  if (startup.kind === 'drawn') {
    const reply = verdict('show', startup.response);
    const data: Data = { ...reply.data, started: true };
    delete data.preparationViewer;
    delete data.reattached;
    delete data.log;
    return { ...reply, data, log: startup.log };
  }
  const { reply } = startup;
  if (startup.kind === 'reply' || reply.data?.authenticationFailed) return reply;
  const started = { ...target, port: startup.port };
  if (await launcher.needsStart(started, given.target)) return reply;
  const result = await request(launcher, call, started, 'show', given);
  return result.kind === 'answered' ? shown(launcher, started, call.lang, result.reply, reply) : reply;
}

export async function show(launcher: AgentLauncher, call: Call, target: Target, given: Show): Promise<Answer> {
  const name = given.target;
  const finish = (reply: Reply, preview?: NamedPreview) => answered('show', reply, call.lang, preview);
  if (await launcher.needsStart(target, name)) return finish(await startAndShow(launcher, call, target, given));
  const result = await request(launcher, call, target, 'show', given);
  if (result.kind === 'answered') return finish(await shown(launcher, target, call.lang, result.reply));
  const missing = result.reply;
  if (missing.data?.server !== false || missing.data.authenticationFailed) return finish(missing);
  if (isAbsolute(name)) {
    const file = await stat(name).catch(() => null);
    return finish(file?.isFile() ? await startAndShow(launcher, call, target, given) : missing);
  }
  const found = await launcher.findPreview(given.project ?? call.cwd, name);
  if (!found) return finish(missing);
  if ('code' in found) return finish(found);
  const preview = { ...found, name, ...('index' in given && { index: given.index }), ...('params' in given && { params: given.params }) };
  return finish(await startAndShow(launcher, call, target, given, preview), preview);
}
