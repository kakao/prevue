import type { ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { closeSync, existsSync, globSync, mkdirSync, openSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import * as auth from './auth.ts';
import * as bg from './background.ts';
import { type Data, fail, objectOf, read, type Result } from './common.ts';
import { stopServers } from './prepare.ts';
import { archiveLog, cacheArgs, copyJars, sweepJars } from './process.ts';
import { javaBinary, sdkDefault, serverJvmArgs, windows } from './host.ts';
import { identity, signal0 } from './records.ts';
import { processStart } from './windowsPermissions.ts';
import { service } from './windowsProcess.ts';
import { Runtime, realpathIfPresent } from './runtime.ts';
import { keyOf, keyOfStatus, own } from './seats.ts';

const failure = /^\[prevue [0-9:]+\] (서버 실패|서버 시작·실행 실패|포트를 열지 못했다)/;
const noise = /^(Temporary AOTConfiguration|Launching child process|Picked up JAVA_TOOL_OPTIONS|Reading AOTConfiguration|AOTCache creation|Removed temporary AOT|\[[0-9.]*s\]\[[a-z]* *\] *\[(aot|cds))/;
const flags = { classpath: '--classpath', resourcesFrom: '--resources-from', show: '--show', watch: '--watch', noWatch: '--no-watch', idle: '--idle' };

export function serverFlags(given: Data): string[] {
  return Object.entries(flags).flatMap(([key, option]) => {
    const value = given[key];
    if (!value) return [];
    if (value === true) return [option];
    return (Array.isArray(value) ? value : [value]).flatMap(item => [option, String(item)]);
  });
}

export function reason(log: string) {
  const lines = log.split(/\r?\n/);
  const last = lines.filter(line => failure.test(line)).at(-1) ??
    lines.filter(line => line.trim() && !noise.test(line) && !line.trimStart().startsWith('at ')).at(-1);
  return last?.replaceAll('\t', ' ').replace(/[\x00-\x1f]/g, '') ?? '';
}

type StopItem = number | { port: number; repo: string };

export class Server extends Runtime {
  logPath(port: string) {
    return join(this.seats.directory, `server-${port}.log`);
  }

  private pid(port: string) {
    const text = read(join(this.seats.directory, `server-${port}.pid`)).trim();
    return identity(text)?.pid;
  }

  private dropJars(port: string) {
    if (this.seats.alive(new Set([port])).length) return;
    const prefix = join(this.seats.directory, 'server-' + port);
    rmSync(prefix + '.jarkey', { force: true });
    rmSync(prefix + '.jars', { recursive: true, force: true });
  }

  private post(port: string, body: Data, session: string) {
    return this.seats.request(port, '/shutdown', 120, JSON.stringify(body), false, session);
  }

  async awaitExit(port: string, pid = this.pid(port), attempts = 140) {
    if (!pid || !this.seats.alive(new Set([port])).length) return true;
    for (let n = 0; n < attempts; n++) {
      if (signal0(pid) === 'esrch') return true;
      await delay(250);
    }
    return false;
  }

  private signal(port: string, pid: number, signal: NodeJS.Signals) {
    if (windows || this.pid(port) !== pid || this.seats.alive(new Set([port]))[0]?.[1] !== 'server') return false;
    try { process.kill(pid, signal); return true; }
    catch (error) { return (error as NodeJS.ErrnoException).code === 'ESRCH'; }
  }

  private async finish(port: string, pid: number | undefined, force: boolean) {
    if (!pid || (!force && await this.awaitExit(port, pid))) return true;
    for (const signal of ['SIGTERM', 'SIGKILL'] as const) {
      if (signal0(pid) === 'esrch') return true;
      if (!this.signal(port, pid, signal)) return false;
      if (await this.awaitExit(port, pid, 20)) return true;
    }
    return false;
  }

  private async verified(port: string, key: string, session: string, mine: boolean) {
    const raw = await this.seats.status(port, 5, true);
    if (!raw || (key && keyOfStatus(raw) !== key) || (mine && !own([port + '\t' + raw], this.root, true).length) ||
      session !== auth.selected(this.seats.directory, port)) throw new auth.AuthenticationFailed();
    return objectOf(raw);
  }

  async restart(port: string, key: string, reattach = true) {
    const session = auth.selected(this.seats.directory, port);
    if (!session) throw new auth.AuthenticationFailed();
    const { viewers } = await this.verified(port, key, session, true);
    const marker = join(this.seats.directory, 'reattach-' + port);
    mkdirSync(dirname(marker), { recursive: true, mode: 0o700 });
    if (reattach && viewers > 0) writeFileSync(marker, Math.floor(Date.now() / 1000) + '\n');
    else rmSync(marker, { force: true });
    const [, status] = await this.post(port, reattach ? { restart: true } : {}, session);
    if (status === '401') throw new auth.AuthenticationFailed();
  }

  async stop(given: Data, port: string, key: string): Promise<Result> {
    const mine = !!given.mine;
    const multi = mine || !!given.all;
    let previous = this.seats.unauthenticated();
    let stopped: Data[];
    const unconfirmed: Data[] = [];
    const targets = new Map<string, StopItem>();
    if (multi) {
      await stopServers();
      const records = globSync('*/preparing.json', { cwd: this.projects }).map(record => join(this.projects, record));
      stopped = mine ? await bg.stop(records, this.root, '', '', unconfirmed) :
        await bg.stop([this.setupRecord, ...records], '', this.home, dirname(this.projects), unconfirmed);
      let rows = await this.seats.live();
      if (mine) {
        const lines = await Promise.all(rows.map(async ([p]) => p + '\t' + await this.seats.status(p)));
        const ports = new Set(own(lines, this.root, true).map(line => line.split('\t')[0]));
        rows = rows.filter(([p]) => ports.has(p));
        previous = previous.filter(item => realpathIfPresent(item.root) === realpathIfPresent(this.root));
      }
      for (const [p, , repo] of rows) targets.set(p, { port: Number(p), repo });
      for (const item of previous) targets.set(item.port, { port: Number(item.port), repo: item.key });
    } else {
      stopped = key ? await bg.stop([this.preparing(key)], '', '', '', unconfirmed) : [];
      const ports = key ? (await this.seats.repoServers(key, 2, true)).map(line => line.split('\t')[0]) : [port];
      previous = previous.filter(item => key ? item.key === key : ports.includes(item.port));
      for (const p of [...ports, ...previous.map(item => item.port)]) targets.set(p, Number(p));
    }
    const dir = this.seats.directory;
    auth.cancelRestarts(dir, multi || key ? undefined : port, mine ? this.root : undefined, multi ? undefined : key);
    const done: StopItem[] = [];
    const failed: StopItem[] = [];
    if (!multi && !stopped.length && !unconfirmed.length && (!targets.size || (!key && !this.pid(port) && !auth.selected(dir, port)))) {
      if ((await this.seats.request(port, '/status', 2))[2] === 7) {
        targets.delete(port);
        done.push(Number(port));
      }
    }
    const sent = await Promise.all([...targets].map(async ([p, value]) => {
      const session = auth.selected(dir, p);
      const pid = this.pid(p);
      const unsigned = previous.find(item => item.port === p);
      const refused = { p, value, session, pid, status: '401', transport: 22 };
      if (unsigned) {
        const current = this.seats.unauthenticated().find(item => item.port === p);
        if (!pid || current?.key !== unsigned.key || current.root !== unsigned.root || !this.signal(p, pid, 'SIGTERM')) return refused;
        return { ...refused, status: '200', transport: 0 };
      }
      if (!session) return refused;
      try {
        if (key || mine) await this.verified(p, key, session, true);
      } catch (error) {
        if (error instanceof auth.AuthenticationFailed) return refused;
        throw error;
      }
      const [, status, transport] = await this.post(p, {}, session);
      return { p, value, session, pid, status, transport };
    }));
    for (const { p, value, session, pid, status, transport } of sent) {
      if (status === '401' || !await this.finish(p, pid, !transport && status !== '200')) {
        failed.push(value);
        continue;
      }
      if (session) rmSync(session, { recursive: true, force: true });
      this.dropJars(p);
      sweepJars(dir);
      done.push(value);
    }
    const ok = !failed.length && !unconfirmed.length;
    const result: Data = multi ? { ok, stopped: done.length, servers: done } : { ok, ports: done };
    if (stopped.length) result.stoppedPreparing = stopped;
    if (unconfirmed.length) Object.assign(result, { failedPreparing: unconfirmed, error: "Couldn't confirm that the background preparation stopped" });
    if (failed.length) Object.assign(result, { failed, error: "Couldn't stop the servers in failed — they're still running" });
    return [result, ok ? 0 : 1];
  }

  failures(port: string) {
    return read(this.logPath(port)).split('\n').some(line => failure.test(line));
  }

  protected async begin(given: Data, settings: Record<string, string>, port: string) {
    const directory = auth.trusted(this.seats.directory);
    this.seats.alive(undefined, true);
    for (const name of readdirSync(directory)) {
      const match = /^server-(\d+)\.(?:jarkey|jars)$/.exec(name);
      if (match) this.dropJars(match[1]);
    }
    const [cp, bridge] = copyJars(directory, port, settings);
    const [java] = this.jdk();
    const opens = ['java.base/java.lang', 'java.base/java.util', 'java.desktop/sun.awt.image', 'java.base/java.nio'];
    const jvm = ['-Xmx' + (process.env.PREVUE_HEAP || '2g'), '-XX:+UseG1GC', '-XX:MinHeapFreeRatio=10',
      '-XX:MaxHeapFreeRatio=30', '-XX:G1PeriodicGCInterval=30000', '-Djava.awt.headless=true',
      ...opens.map(pkg => '--add-opens=' + pkg + '=ALL-UNNAMED'), ...serverJvmArgs()];
    const { flags, cache, lock } = cacheArgs(java, [...jvm, cp], join(this.home, 'aot'));
    const args = [...jvm, ...flags, '-cp', cp, 'prevue.server.MainKt', '--layoutlib', settings.PREVUE_LAYOUTLIB,
      '--compiler', settings.PREVUE_COMPILER, '--bridge', bridge, '--viewer', settings.PREVUE_VIEWER,
      ...serverFlags(given), '--port', port, '--root', this.root];
    const pidFile = join(directory, `server-${port}.pid`);
    const target = [this.root, realpathIfPresent(given.classpath), given.resourcesFrom ?? null, keyOf([given.classpath])];
    const folder = auth.session(directory, port, JSON.stringify(target));
    const env: NodeJS.ProcessEnv = { ...process.env, PREVUE_PID_FILE: pidFile, PREVUE_SESSION: resolve(folder) };
    if (windows && !env.ANDROID_HOME) {
      const sdk = env.ANDROID_SDK_ROOT || sdkDefault;
      if (existsSync(sdk)) env.ANDROID_HOME = sdk;
    }
    const log = this.logPath(port);
    archiveLog(log);
    const fd = openSync(log, 'w');
    let child: ChildProcess;
    try {
      child = service(join(java, 'bin', javaBinary), args, { env, stdio: ['ignore', fd, fd] });
      await once(child, 'spawn');
    } catch (error) {
      writeFileSync(fd, String(error) + '\n');
      fail(`The server didn't start — ${error}`, 3, { log });
    } finally {
      closeSync(fd);
    }
    try {
      if (windows) {
        const started = processStart(child.pid!);
        auth.write(pidFile, started ? `${child.pid} ${started}\n` : child.pid + '\n');
      } else writeFileSync(pidFile, child.pid + '\n');
    } catch (error) {
      child.kill();
      fail(`Couldn't publish the preview server's PID: ${error}`, 3, { log });
    }
    child.unref();
    if (lock) writeFileSync(join(lock, 'pid'), child.pid + '\n');
    const booting = () => child.exitCode === null && !child.signalCode && !this.failures(port);
    for (let round = 0; round < 2; round++) {
      for (let n = 0; n < 60 && booting(); n++) {
        if (await this.seats.status(port, 1)) break;
        await delay(500);
      }
      if (!round && cache && read(log).split('\n').some(line =>
        /\[(error|warning) *\]\[(aot|cds)/.test(line) && !line.includes('Preload Warning'))) rmSync(cache, { force: true });
    }
    if (await this.seats.status(port)) return;
    if (booting()) fail('The server is still starting — call status with project set to the repository folder', 3, { log });
    const why = reason(read(log));
    fail("The server didn't start" + (why ? ' — ' + why : ''), 3, { log });
  }
}
