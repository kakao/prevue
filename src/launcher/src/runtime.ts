import { spawn } from 'node:child_process';
import { globSync, realpathSync, statSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import * as bg from './background.ts';
import {
  absolute, binary, call, CHECKOUT, type Call, type Data, DIST, executionHome, fail, NETWORK_BLOCKED, NO_GRADLEW,
  repoKey, repoRoot, type Result, ResultError, ROOT, viewerAt, workerArgv, workingDirectory,
} from './common.ts';
import * as java from './java.ts';
import * as plan from './plan.ts';
import { locateModule, moduleDir } from './project.ts';
import { keyOfStatus, restartStale, Seats, serverStatus } from './seats.ts';
import { baked, toolchain } from './toolchain.ts';

function loopbackBlocked() {
  return new Promise<boolean>(resolve => {
    const server = createServer(socket => socket.destroy());
    function finish(error?: NodeJS.ErrnoException) {
      server.close();
      resolve(error?.code === 'EPERM' || error?.code === 'EACCES');
    }
    server.on('error', finish);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') return finish();
      const socket = createConnection(address.port, '127.0.0.1');
      socket.setTimeout(1000, () => { socket.destroy(); finish(); });
      socket.once('error', finish);
      socket.once('connect', () => { socket.destroy(); finish(); });
    });
  });
}

export async function sandboxResponse(command: string) {
  const agent = process.env.ANTIGRAVITY_AGENT === '1' && await loopbackBlocked() ? 'agy' :
    ['setup', 'warmup'].includes(command) && process.env.CODEX_SANDBOX === 'seatbelt' ? 'Codex' : '';
  if (agent) return { ok: false, needsEscalation: true,
    error: `${command} doesn't run inside the ${agent} sandbox — report the restriction and stop` };
}

function runBuild(argv: string[], cwd: string, env: NodeJS.ProcessEnv, offline = false) {
  return new Promise<{ code: number; output: string }>(resolve => {
    const target = offline ? 'pipe' : 'inherit';
    const child = spawn(argv[0], argv.slice(1), { cwd, env, stdio: ['ignore', offline ? 'pipe' : 2, target] });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream?.setEncoding('utf8').on('data', chunk => { output += chunk; });
    child.on('error', error => { process.stderr.write(error.message + '\n'); });
    child.on('close', code => resolve({ code: code ?? 1, output }));
  });
}

export function blockedAt(port: string) {
  return { ok: false, error: NETWORK_BLOCKED, port: Number(port), networkBlocked: true };
}

export class Runtime {
  readonly call: Call;
  readonly root = ROOT;
  readonly dist = DIST;
  readonly checkout = CHECKOUT;
  readonly dumpInit = CHECKOUT ? join(CHECKOUT, 'src/server/gradle/dump-classpath.init.gradle.kts') :
    join(DIST, 'toolchain/dump-classpath.init.gradle.kts');
  readonly projects = join(homedir(), '.prevue/projects');
  readonly setupRecord = join(dirname(this.projects), 'setup-preparing.json');
  readonly home = executionHome();
  readonly seats: Seats;
  private chosen?: [string, string];

  constructor(input: Partial<Call> = {}) {
    this.call = { cwd: workingDirectory(), by: 'agent', lang: '', detail: false, mcp: false, background: '',
      preparation: '', portBase: Number(process.env.PREVUE_PORT_BASE || '8791'), ...input };
    if (!Number.isSafeInteger(this.call.portBase) || this.call.portBase < 1) fail('PREVUE_PORT_BASE takes a port number');
    this.seats = new Seats(this.root, this.home, this.call.portBase, this.call.signal);
    if (this.call.jdk?.length) this.chosen = this.call.jdk;
  }

  preparing(key: string) {
    return join(this.projects, key, 'preparing.json');
  }

  viewer(port: string) {
    return viewerAt(port, this.call.lang);
  }

  unreachable(port: string) {
    if (this.seats.alive(new Set([port])).length) return blockedAt(port);
    return { ok: false, error: `No server (http://127.0.0.1:${port}) — call doctor with file set to the absolute preview file path`, server: false };
  }

  jdk() {
    return this.chosen ??= java.jdk();
  }

  runtimeMissing(sdkRequired = true): [string, string, string, string] {
    const [home, source] = this.jdk();
    const version = java.version(home);
    const executable = binary(join(home, 'bin/java'));
    const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || join(homedir(), 'Library/Android/sdk');
    const missing = sdkRequired && !globSync('platforms/*/android.jar', { cwd: sdk })
      .some(file => statSync(join(sdk, file), { throwIfNoEntry: false })?.isFile());
    return [executable && (!version || version >= 21) ? '' : home, executable && version ? String(version) : '', missing ? sdk : '', source];
  }

  requireRuntime(sdkRequired = true) {
    const missing = this.runtimeMissing(sdkRequired);
    if (missing[0] || missing[2]) throw new ResultError(plan.runtimeMissing(...missing), 3);
  }

  gradleJdk(repo: string, dir: string) {
    return java.gradleJdk(repo, dir, this.projects);
  }

  plan(file: string, project = '', module = ''): [Data, number] {
    const repo = repoRoot(project || file || this.call.cwd);
    if (!repo) return [{ ok: false, error: NO_GRADLEW }, 2];
    if (!module) {
      const [found, problem] = locateModule(repo, file);
      if (problem) return [problem, 2];
      module = found;
    }
    module = ':' + module.replace(/^:+/, '');
    return plan.plan(repo, module, file, baked(toolchain(this.dist)), this.gradleJdk(repo, moduleDir(repo, module)), this.projects);
  }

  async doctor(file: string): Promise<[Data, number]> {
    const [out, code] = this.plan(file);
    const key = repoKey(repoRoot(file));
    const port = key && await this.seats.choose(key, out.module || '');
    const raw = port ? await this.seats.status(port, 2, true) : '';
    const alive = !!keyOfStatus(raw);
    const blocked = !!port && !alive && (await this.seats.unreachable(new Set([port]))).length > 0;
    const [module, modules] = serverStatus(alive ? raw : '');
    const records = [this.setupRecord];
    const runs = [join(dirname(this.projects), 'setup-runs.jsonl')];
    if (key) {
      records.push(this.preparing(key));
      runs.push(join(this.projects, key, 'warmup-runs.jsonl'));
    }
    const last = runs.map(path => bg.lastRun(path, file)).filter((row): row is Data => !!row);
    return plan.doctor(out, code, alive, port && (alive || blocked) ? this.viewer(port) : '', file, module, blocked,
      NETWORK_BLOCKED, process.env, modules, restartStale(raw, file), ...this.runtimeMissing(), bg.preparing(records), last,
      alive ? this.seats.activeDumps(port, key) : []);
  }

  doctorCommand(given: Data) {
    const file = absolute(given.file);
    if (!file) fail('No such file: ' + given.file);
    return this.doctor(file);
  }

  background(command: 'setup' | 'warmup', record: string, file: string, given: Data, enabled: boolean, following?: Data) {
    if (this.call.background === record) return null;
    if (!enabled) return bg.refuse(record, following);
    const child = { ...this.call, background: record, jdk: this.jdk() };
    const log = join(dirname(record), command + '-background.log');
    const runs = join(dirname(record), command + '-runs.jsonl');
    const home = realpathIfPresent(this.home);
    return bg.start(record, log, runs, command, this.root, file, workerArgv(child, command, given), home, following);
  }

  async setup(given: Data): Promise<Result> {
    const offline = !!given.offline;
    const had = baked(toolchain(this.dist));
    this.requireRuntime(false);
    const env = { ...process.env, JAVA_HOME: this.jdk()[0] };
    const started = this.background('setup', this.setupRecord, '', { offline }, given.background);
    if (started) return started;
    if (this.checkout) {
      const build = await runBuild(['sh', join(this.checkout, 'tools/bake-plugin.sh'), this.dist], this.checkout,
        { ...env, GRADLE_FLAGS: offline ? '--offline' : '' });
      if (build.code) fail("Couldn't build this checkout's executable — the cause is in the output above", 1);
    }
    const result = await runBuild(['./gradlew', '-q', 'syncToolchain', ...(offline ? ['--offline'] : [])],
      join(this.dist, 'toolchain'), env, offline);
    if (offline) {
      process.stderr.write(result.output.trimEnd() + '\n');
      if (result.code && result.output.includes('available for offline mode')) {
        return [{ ok: false, missing: ['toolchain'], error: 'Cannot build from the downloaded components — they need to be downloaded again',
          nextCall: call('setup') }, 1];
      }
    }
    if (result.code) fail('The toolchain download failed — the cause is in the Gradle output above', 1);
    if (!baked(toolchain(this.dist))) fail(`The build finished but ${this.dist}/server/prevue-env or the toolchain it points to is missing`, 1);
    return [{ ok: true, toolchain: true, alreadyHad: had }, 0];
  }
}

export function realpathIfPresent(path: string) {
  try { return realpathSync(path); } catch { return resolve(path); }
}
