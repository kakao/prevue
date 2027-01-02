import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import * as bg from './background.ts';
import { call, type Data, fail, NO_FREE_SEAT, objectOf, read, repoKey, repoRoot, type Result, ResultError, workerArgv } from './common.ts';
import * as prep from './prepare.ts';
import { dumpSchema, locateModule, outputsChanged } from './project.ts';
import { terminateGroup } from './process.ts';
import { requiredDumpIssue, withAsk } from './plan.ts';
import { blockedAt } from './runtime.ts';
import { hosts, keyOfStatus, serverStatus, startPaths, targetOf } from './seats.ts';
import { reason, Server } from './server.ts';
import { baked, paths, toolchain } from './toolchain.ts';
import { Warmup } from './warmup.ts';

export const REQUEST_LIMIT = 120;
export type LocalCommand = 'doctor' | 'setup' | 'paths' | 'warmup' | 'log' | 'start' | 'stop';
export type StartRequest = { file: string; timeout: number; name?: string; index?: number; params?: Record<string, string> };

function autostart(out: Data, runs: string, file: string) {
  const missing = out.missing?.join(',');
  if (missing === 'dump,server' && !out.dumpOutdated && !out.serverStale) return bg.handoff(runs, file);
  if (missing !== 'server' || !out.classpath || (out.resourcesFrom && !out.resourcesClasspath)) return null;
  return { classpath: out.classpath, ...(out.resourcesFrom && { resourcesFrom: out.resourcesClasspath }) };
}

export class Launcher extends Server {
  private async interruptible(argv: string[], signal: AbortSignal): Promise<Result> {
    const [node, ...args] = argv;
    const child = spawn(node, args, { stdio: ['ignore', 'ignore', 'inherit', 'ipc'], detached: true });
    let result: Result | undefined;
    child.once('message', (value: Result) => { result = value; });
    let terminated: Promise<void> | undefined;
    const cancel = () => {
      if (child.pid) terminated = terminateGroup(child.pid, 3000);
    };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      const [code] = await once(child, 'close');
      signal.throwIfAborted();
      return result ?? [{ ok: false, error: 'Launcher worker exited without a result' }, code || 1];
    } finally {
      signal.removeEventListener('abort', cancel);
      await terminated;
    }
  }

  async run(command: LocalCommand, given: Data, port: string, key = ''): Promise<Result> {
    const { signal } = this.call;
    signal?.throwIfAborted();
    if (signal && ['setup', 'warmup', 'start'].includes(command)) {
      return this.interruptible(workerArgv(this.call, command, given, port, key), signal);
    }
    try {
      switch (command) {
        case 'doctor': return await this.doctorCommand(given);
        case 'setup': return await this.setup(given);
        case 'paths': return [paths(this.root, this.dist, this.projects), 0];
        case 'warmup': return await this.warmup(given, port);
        case 'log': {
          const log = spawn('tail', ['-n', String(given.lines ?? 40), this.logPath(port)], {
            stdio: ['ignore', 'pipe', 'inherit'],
          });
          let text = '';
          log.stdout.setEncoding('utf8').on('data', part => { text += part; });
          const [code] = await once(log, 'close');
          return [text.replace(/\n+$/, ''), code ?? 1];
        }
        case 'start': return await this.start(given, port, key);
        case 'stop': return await this.stop(given, port, key);
        default: fail('Unknown launcher command: ' + command);
      }
    } catch (error) {
      if (error instanceof ResultError) return [error.response, error.code];
      throw error;
    }
  }

  async startFor(request: StartRequest, explicitPort = ''): Promise<[Data | string, number, string | null]> {
    this.call.signal?.throwIfAborted();
    const { file, timeout, index, params, name } = request;
    let [out] = await this.doctor(file);
    const key = repoKey(repoRoot(file));
    const record = this.preparing(key);
    const preparing = () => out.missing?.includes('preparing') &&
      out.missing.every((item: string) => item === 'preparing' || item === 'server');
    if (preparing()) {
      await bg.wait(timeout, [this.setupRecord, record], this.call.signal);
      [out] = await this.doctor(file);
    }
    const args = autostart(out, join(dirname(record), 'warmup-runs.jsonl'), file);
    if (args) {
      const show = (name || file) + (index == null ? '' : '#' + index);
      const given = { ...args, file, show, timeout, ...(params && { params }) };
      const port = explicitPort || await this.seats.choose(key, ...targetOf(startPaths(given)));
      if (!port) return [{ ok: false, error: NO_FREE_SEAT }, 3, null];
      const [result, code] = await this.run('start', given, port, key);
      return [result, code, port];
    }
    if (out.missing?.join(',') === 'server') {
      out = Object.fromEntries(Object.entries(out).filter(([key]) => ['ok', 'missing', 'nextCall', 'viewer'].includes(key)));
    }
    if (preparing()) out.outcome = 'Preparing';
    return [out, 3, null];
  }

  private preparation(command: string, port: string, given: Data) {
    return prep.run(command, port, given, { ...this.call, jdk: this.jdk() });
  }

  async warmup(given: Data, port: string): Promise<Result> {
    if (given.show && !given.background && !this.call.preparation) return this.preparation('warmup', port, given);
    const warmup = new Warmup(this, given);
    const { show, target, background, ...args } = given;
    const started = this.background('warmup', warmup.record, warmup.file, args, background, bg.showCall(warmup.file, target, warmup.repo));
    if (started) return started;
    if (this.call.background === warmup.record) return warmup.run();
    return bg.foreground(warmup.record, 'warmup', warmup.file, () => warmup.run());
  }

  private async drawn(port: string, given: Data, timeout: number, log = '', more: Data = {}): Promise<Result | null> {
    const [target, index] = given.show.split('#');
    const body = { target, timeout, detail: this.call.detail, by: this.call.by,
      ...(index && { index: Number(index) }), ...(given.params && { params: given.params }) };
    const [raw, status, rc] = await this.seats.checkedRequest(port, '/show', timeout + REQUEST_LIMIT, JSON.stringify(body));
    if (rc) return null;
    const data = objectOf(raw);
    if (!Object.keys(data).length) return [raw, 1];
    if (log || data.tab) more = { viewer: this.viewer(port), ...more };
    if (log && data.outcome === 'TimedOut') more.log = log;
    const { cards, ...result } = data;
    return [{ ...result, ...more, ...(cards !== undefined && { cards }) }, data.exitCode ?? Number(status !== '200')];
  }

  private async start(given: Data, port: string, key: string): Promise<Result> {
    const unreachable = () => {
      const records = this.seats.ports().filter(p => Number(p) === Number(port));
      return this.seats.unreachable(new Set([port, ...records]));
    };
    if (!this.call.preparation && !keyOfStatus(await this.seats.status(port, 2, true)) && !(await unreachable()).length) {
      this.requireRuntime();
      return this.preparation('start', port, given);
    }
    const settings = toolchain(this.dist);
    if (!baked(settings)) return [{ ok: false, missing: ['toolchain'],
      error: 'No toolchain. Ask for approval before setup.', nextCall: call('setup') }, 3];
    if (this.checkout && read(join(this.root, 'VERSION')) !== read(join(this.dist, 'VERSION'))) {
      copyFileSync(join(this.root, 'VERSION'), join(this.dist, 'VERSION'));
    }
    const dump = objectOf(read(given.classpath));
    const resources = given.resourcesFrom && objectOf(read(given.resourcesFrom));
    if ([dump, resources].some(record => record?.schema != null && record.schema !== dumpSchema)) {
      return [{ ok: false, missing: ['dump'], error: 'Old classpath dump. Run warmup again to record Kotlin source fingerprints.' }, 3];
    }
    const { project: module = '', variant = '' } = dump;
    const state = await this.seats.status(port, 2, true);
    const [current] = serverStatus(state);
    const disabled = !!given.noOpen || process.env.NO_OPEN === '1' || !!this.call.preparation;
    const existing = !!keyOfStatus(state);
    if (existing) {
      if (module && current && !hosts(state, module, variant)) {
        fail(`That seat (${port}) has another app's server drawing ${current} — call show with the absolute file path as target`, 3);
      }
    } else {
      if (outputsChanged(dump) || (resources && outputsChanged(resources))) {
        return [{ ok: false, missing: ['dump'], error: 'Kotlin outputs changed. Run warmup again to confirm the build inputs.' }, 3];
      }
      this.requireRuntime();
      const file = given.file || (given.show?.startsWith('/') ? given.show.split('#')[0] : '');
      const repo = file && repoRoot(file);
      const requested = repo ? locateModule(repo, file)[0] : '';
      const issue = requiredDumpIssue([given.classpath, given.resourcesFrom].filter(Boolean), requested, file, false);
      if (issue) return [withAsk({ ok: false, missing: ['dump'], error: issue.why, ...issue }, ['dump']), 1];
      if (module && key) {
        const overlay = '/overlay/' + module.replace(/^:+/, '').replaceAll(':', '_') + '"';
        for (const record of await this.seats.repoServers(key)) {
          if (!record.includes(overlay)) continue;
          const previous = record.split('\t')[0];
          process.stderr.write(`prevue: stopping the server (${previous}) drawing another variant of ${module} and starting ${variant}\n`);
          await this.restart(previous, key, false);
          await this.awaitExit(previous);
        }
      }
      if ((await unreachable()).length) return [blockedAt(port), 3];
      if ((await this.seats.checkedRequest(port, '/server', 2))[2] !== 7) {
        fail('Port is occupied or cannot be authenticated. Check the Prevue installation and version.', 3);
      }
      if (this.call.preparation) {
        try { prep.updateState(this.call.preparation, { phase: 'environment', server: `http://127.0.0.1:${port}/` }); }
        catch (error) { process.stderr.write(String(error) + '\n'); }
      }
      await this.begin(given, settings, port);
    }
    this.seats.markRecent(key, port);
    const viewer = this.viewer(port);
    if (existing && given.show) {
      const answer = await this.drawn(port, given, given.timeout || 30);
      await prep.openBrowser(viewer, disabled);
      return answer ?? [this.unreachable(port), 3];
    }
    const opened = await prep.openBrowser(viewer, disabled);
    if (given.show) {
      const log = this.logPath(port);
      const answer = await this.drawn(port, given, given.timeout || 60, log, opened ? {} : { opened: false });
      if (answer) return answer;
      if (this.failures(port)) {
        const why = reason(read(log));
        fail('The server stopped' + (why ? ' — ' + why : ''), 3, { log });
      }
      return [this.unreachable(port), 3];
    }
    const [raw, , rc] = await this.seats.checkedRequest(port, '/status', 2, undefined, true);
    return [raw, existing ? 0 : rc];
  }
}
