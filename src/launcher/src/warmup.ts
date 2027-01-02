import { spawn } from 'node:child_process';
import {
  appendFileSync, closeSync, linkSync, lstatSync, mkdirSync, mkdtempSync, openSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import {
  absolute, call, type Data, fail, NO_GRADLEW, objectOf, read, repoKey, repoRoot, type Result, ResultError,
} from './common.ts';
import { gradle } from './gradle.ts';
import { buildFingerprint, jdkError } from './java.ts';
import type { Launcher } from './launcher.ts';
import { localTime, withAsk } from './plan.ts';
import {
  dumpHosts, dumpPath, dumpSchema, locateModule, moduleDir, pick, pickProvider, remember, resourceApks, resourceVariant, settingsModules,
  stampBuildFiles, variantsObserved,
} from './project.ts';
import { hosts, own, restartStale } from './seats.ts';

type Target = [module: string, variant: string, output: string];
type DumpFailure = { response: Data; retry?: string; host?: [string, string] };

function colon(name: string) {
  return name ? ':' + name.replace(/^:+/, '') : '';
}

function dumpError(path: string, module: string, variant: string) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat?.isFile() || !stat.size) return 'The dump is empty — check that ' + module + ' has the android extension';
  const data = objectOf(read(path));
  if (data.schema !== dumpSchema || data.project !== module || data.variant !== variant || !Array.isArray(data.classPath) ||
      !Array.isArray(data.compileClassPath) || !data.compileClassPath.some((path: unknown) => typeof path === 'string' && path.trim())) {
    return 'Invalid classpath dump for ' + module + ' / ' + variant;
  }
  return '';
}

function gradleWhy(log: string) {
  let inside = false, last = '';
  for (const line of log.split(/\r?\n/)) {
    if (line.startsWith('* What went wrong')) inside = true;
    if (line.startsWith('* Try')) inside = false;
    if (inside && /^ *> /.test(line)) last = line.replace(/^ *> /, '');
  }
  return last;
}

function chooseApp(repo: string, file: string, module: string, options: string[], fields: Data) {
  const args = { file, module: file ? undefined : module, project: repo };
  return withAsk({
    ok: false, need: 'choose', choose: ['resourcesFrom'], module, ...fields,
    nextCall: call('warmup', args, 'resourcesFrom', options),
  });
}

export function dumpFailure(log: string, module: string, variant: string, given: boolean,
  resources = '', file = '', repo = ''): DumpFailure {
  const why = gradleWhy(log) || 'check the module name and variant (' + module + ' / ' + variant + ')';
  const response = { ok: false, error: 'the classpath dump failed — ' + why, hint: 'details are in the Gradle output above' };
  if (!why.includes('is a KMP module — it is drawn from the dump of the Android app module')) {
    const names = /debug variant candidates: (.*)/.exec(why)?.[1];
    const retry = !given && names ? pick(names.split(/[\s,]+/))[0] : '';
    return { response, retry: retry === variant ? '' : retry };
  }
  const apps = /apps that include it: (.*)$/.exec(why)?.[1] || '';
  const candidates = new Map<string, string[]>();
  for (const [, app, variants] of apps.matchAll(/(:\S+) \[([^\]]*)\]/g)) candidates.set(app, variants.split(/[\s,]+/));
  const options = [...candidates.keys()].sort();
  let app = colon(resources);
  if (!app && options.length === 1) app = options[0];
  if (app && (!candidates.size || candidates.has(app))) {
    const chosen = pick(candidates.get(app) || [])[0] || (repo && resourceVariant(repo, app, 'debug')) || 'debug';
    return { response, host: [app, chosen] };
  }
  if (!options.length) return { response };
  const reason = app ? app + " doesn't include " + module : module + ' is included by more than one app';
  const error = reason + ' — ' + module + ' is a KMP module drawn from the dump of an app that includes it; choose that app via resourcesFrom';
  return { response: chooseApp(repo, file, module, options, { error }) };
}

function combinedVariant(repo: string, module: string, variant: string, by: string, resources: string) {
  const app = colon(resources);
  if (!app || !variant || by === 'assumed' || app === module) return '';
  if (resourceApks(repo).some(row => row.module === module && row.variant === variant)) return '';
  const name = resourceVariant(repo, app, variant);
  return variantsObserved(repo, app).includes(name) ? name : '';
}

function recordBuild(timing: string, start: number, code: number, runs: string, java: string,
  targets: Target[], log: string, repo: string) {
  const end = Date.now();
  const times: Data = { ...objectOf(read(timing)), start, end };
  const phases: Record<string, number> = {};
  const keys = ['start', 'initAt', 'settingsAt', 'configuredAt', 'graphAt', 'dumpedAt', 'end'];
  for (const [index, phase] of ['startup', 'settings', 'configure', 'graph', 'execute', 'finish'].entries()) {
    const from = keys[index], to = keys[index + 1];
    if (from in times && to in times) phases[phase] = times[to] - times[from];
  }
  const tasks = ['graphTasks', 'ran', 'upToDate', 'fromCache', 'noSource', 'skipped'];
  const record: Data = {
    at: localTime(start), ok: code === 0, targets: targets.map(([module, variant]) => module + '/' + variant),
    ms: end - start, phases, tasks: Object.fromEntries(tasks.filter(key => key in times).map(key => [key, times[key]])),
    gradleJdk: java || null,
  };
  if (code && java && jdkError(log)) {
    record.jdkFailed = true;
    record.buildFiles = buildFingerprint(repo);
    process.stderr.write('prevue: Gradle failed with a JDK error on ' + java + ' — the next warmup picks a JDK of another version\n');
  }
  try {
    mkdirSync(dirname(runs), { recursive: true });
    appendFileSync(runs, JSON.stringify(record) + '\n');
    const lines = read(runs).trimEnd().split('\n');
    if (lines.length > 1000) {
      const tmp = runs + '.' + process.pid;
      writeFileSync(tmp, lines.slice(-500).join('\n') + '\n');
      renameSync(tmp, runs);
    }
  } catch {}
  return end - start;
}

export function warmupServers(lines: string[], module: string, variant: string, root: string, file: string) {
  const mine = new Set(own(lines, root, true));
  const stop: string[] = [], others: string[] = [];
  for (const line of lines) {
    const at = line.indexOf('\t');
    if (at <= 0) continue;
    const raw = line.slice(at + 1);
    if (hosts(raw, module, variant) || (hosts(raw, module) && restartStale(raw, file).length)) {
      (mine.has(line) ? stop : others).push(line.slice(0, at));
    }
  }
  return { stop, others };
}

export class Warmup {
  private readonly launcher: Launcher;
  readonly repo: string;
  readonly file: string;
  readonly record: string;
  readonly runs: string;
  private module: string;
  private variant: string;
  private given: boolean;
  private resources: string;
  private out: string;
  private java: string;
  private source: string;
  private combined = '';
  private readonly drafts = new Map<string, string>();
  private readonly directories: string[] = [];
  private calls = 0;
  private ms = 0;

  constructor(launcher: Launcher, given: Data) {
    this.launcher = launcher;
    this.file = given.file ? absolute(given.file) : '';
    if (given.file && !this.file) fail('No such file: ' + given.file);
    const place = given.project || this.file || launcher.call.cwd;
    this.repo = repoRoot(place);
    if (!this.repo) fail(NO_GRADLEW + ' (' + place + ')');
    this.record = launcher.preparing(repoKey(this.repo));
    this.runs = join(dirname(this.record), 'warmup-runs.jsonl');
    this.module = colon(given.module);
    if (!this.module) {
      const [module, error] = locateModule(this.repo, this.file, true);
      if (error) throw new ResultError(error, 2);
      this.module = module;
    }
    this.resources = given.resourcesFrom || '';
    this.out = given.out || '';
    const decision = given.variant ? {} : launcher.plan(this.file, given.project, this.module)[0];
    this.variant = given.variant || decision.variant;
    if (!this.variant) throw new ResultError(decision, 2);
    const by = given.variant ? 'given' : decision.variantChosenBy;
    this.given = by === 'given';
    if (given.variant) {
      [this.java, this.source] = launcher.gradleJdk(this.repo, moduleDir(this.repo, this.module)).split('\t');
    } else {
      this.java = decision.gradleJdk || '';
      this.source = decision.gradleJdkFrom || '';
    }
    if (this.variant === 'androidMain') {
      const host = colon(this.resources || decision.host || decision.resourcesFrom);
      if (host) {
        const name = resourceVariant(this.repo, host, this.variant);
        const variant = name === 'androidMain' ? 'debug' : name;
        if (host === colon(decision.host) || dumpHosts(this.output(host, variant), this.repo, this.module)) {
          this.useHost(host, variant);
        }
      }
    } else {
      this.combined = combinedVariant(this.repo, this.module, this.variant, by, this.resources);
    }
  }

  private output(module: string, variant: string) {
    return dumpPath(this.launcher.projects, this.repo, module, variant);
  }

  private useHost(host: string, variant: string) {
    process.stderr.write('prevue: ' + this.module + ' is a KMP module — taking the dump of the app that includes it (' +
      host + ' / ' + variant + ')\n');
    this.module = host;
    this.variant = variant;
    this.given = false;
    this.resources = this.combined = '';
    this.out = this.output(host, variant);
  }

  private async gradle(targets: Target[]) {
    const properties: string[] = [], tasks: string[] = [];
    const drafts: string[] = [];
    for (const [i, [module, variant, output]] of targets.entries()) {
      mkdirSync(dirname(output), { recursive: true });
      const directory = mkdtempSync(join(dirname(output), '.prevue-dump-'));
      this.directories.push(directory);
      drafts.push(join(directory, 'dump.json'));
      properties.push('-Dprevue.project.' + i + '=' + module, '-Dprevue.variant.' + i + '=' + variant, '-Dprevue.out.' + i + '=' + drafts[i]);
      tasks.push(module + ':prevueDumpClasspath');
    }
    const dir = mkdtempSync(join(tmpdir(), 'prevue-gradle-'));
    const timing = join(dir, 'timing'), path = join(dir, 'log');
    try {
      writeFileSync(timing, '');
      const fd = openSync(path, 'w');
      const start = Date.now();
      let code: number;
      try {
        code = await new Promise<number>(resolve => {
          const { command, args, options } = gradle(this.repo, ['--init-script', this.launcher.dumpInit, ...properties,
            '-Dprevue.timing=' + timing, ...tasks, '--no-configuration-cache', '-Dorg.gradle.isolated-projects=false', '-q'],
            this.java || process.env.JAVA_HOME || '');
          const child = spawn(command, args, { ...options, stdio: ['ignore', fd, fd] });
          child.once('error', error => {
            writeFileSync(fd, error.message + '\n');
            resolve((error as NodeJS.ErrnoException).code === 'ENOENT' ? 127 : 126);
          });
          child.once('close', code => resolve(code ?? 1));
        });
      } finally {
        closeSync(fd);
      }
      const log = read(path);
      const error = code ? '' : targets.map(([module, variant], i) => dumpError(drafts[i], module, variant)).find(Boolean);
      if (!code && !error) targets.forEach(([, , output], i) => this.drafts.set(output, drafts[i]));
      this.calls++;
      this.ms += recordBuild(timing, start, error ? 1 : code, this.runs, this.java, targets, log, this.repo);
      return { code, log, error };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  private async dump(module: string, variant: string, output: string, given: boolean): Promise<DumpFailure | undefined> {
    process.stderr.write('prevue: calling Gradle once in ' + this.repo + ' (' + module + ' / ' + variant + ')\n');
    const { code, log, error } = await this.gradle([[module, variant, output]]);
    if (log) process.stderr.write(log);
    if (code) return dumpFailure(log, module, variant, given, this.resources, this.file, this.repo);
    if (error) return { response: { ok: false, error } };
  }

  private async dumpPrimary() {
    let failure = await this.dump(this.module, this.variant, this.out, this.given);
    if (failure?.host) {
      this.useHost(...failure.host);
      failure = await this.dump(this.module, this.variant, this.out, this.given);
    }
    if (failure?.retry) {
      process.stderr.write("prevue: there is no variant '" + this.variant + "' — picking " + failure.retry + ' by the rule and taking it again\n');
      this.variant = failure.retry;
      this.out = this.output(this.module, this.variant);
      failure = await this.dump(this.module, this.variant, this.out, this.given);
      if (failure) throw new ResultError(failure.response, 1);
    }
    if (failure) throw new ResultError(failure.response, failure.response.need === 'choose' ? 2 : 1);
  }

  private provider(primary: Data) {
    if (primary.resourceApkPath?.trim()) return '';
    const folder = dirname(this.out);
    if (this.resources) return colon(this.resources);
    const rows = resourceApks(this.repo, primary.moduleDirs);
    const [provider, , options] = pickProvider(rows, this.module, folder);
    if (provider) return provider;
    const left = options.length ? options : settingsModules(this.repo, primary.moduleDirs).filter(name => name !== this.module);
    throw new ResultError(chooseApp(this.repo, this.file, this.module, left, {
      variant: this.variant, resourceApks: rows.filter(row => left.includes(row.module)),
      error: "this module has no resource APK — choose which module's resources to draw with via resourcesFrom",
    }), 2);
  }

  private async takeDumps() {
    process.stderr.write('prevue: Gradle JDK = ' + (this.java || '<none>') + ' (' + this.source + ')\n');
    this.out ||= this.output(this.module, this.variant);
    let together = false, combinedModule = '', combinedOutput = '';
    if (this.combined) {
      combinedModule = colon(this.resources);
      combinedOutput = this.output(combinedModule, this.combined);
      const { code, log, error } = await this.gradle([[this.module, this.variant, this.out], [combinedModule, this.combined, combinedOutput]]);
      together = code === 0 && !error;
      if (together) process.stderr.write(log);
      else process.stderr.write("prevue: couldn't take both at once — taking them one by one\n");
    }
    if (!together) await this.dumpPrimary();
    const primary = objectOf(read(this.drafts.get(this.out)!));
    const resources = this.provider(primary);
    if (!resources) return '';
    if (resources === combinedModule && together) return combinedOutput;
    const variant = resourceVariant(this.repo, resources, this.variant, primary.moduleDirs);
    let output = this.output(resources, variant);
    let failure = await this.dump(resources, variant, output, false);
    if (failure?.retry) {
      output = this.output(resources, failure.retry);
      failure = await this.dump(resources, failure.retry, output, false);
    }
    if (failure) throw new ResultError(failure.response, 1);
    return output;
  }

  private publish(resources: string) {
    const primary = this.drafts.get(this.out)!;
    if (!resources) return renameSync(primary, this.out);
    const draft = this.drafts.get(resources)!;
    const backup = join(dirname(draft), 'previous');
    const previous = lstatSync(resources, { throwIfNoEntry: false });
    if (previous) linkSync(resources, backup);
    renameSync(draft, resources);
    try {
      renameSync(primary, this.out);
    } catch (error) {
      if (previous) renameSync(backup, resources);
      else rmSync(resources);
      throw error;
    }
  }

  private async refreshDumps() {
    const start = Date.now();
    try {
      const resources = await this.takeDumps();
      if (resources && resolve(resources) === resolve(this.out)) fail('The two dumps need separate paths', 1);
      if (resources && !objectOf(read(this.drafts.get(resources)!)).resourceApkPath?.trim()) {
        fail('The resource provider dump has no resource APK', 1);
      }
      const outputs = [resources, this.out].filter(Boolean);
      for (const output of outputs) stampBuildFiles(this.drafts.get(output)!, this.repo, start);
      this.publish(resources);
      return resources;
    } catch (error) {
      if (error instanceof ResultError) throw error;
      fail('Could not prepare classpath dumps — ' + error, 1);
    } finally {
      for (const directory of this.directories) rmSync(directory, { recursive: true, force: true });
    }
  }

  async run(): Promise<Result> {
    const resources = await this.refreshDumps();
    try {
      if (resources && this.resources) remember(dirname(this.out), this.module, colon(this.resources));
      if (this.java) writeFileSync(join(dirname(this.runs), 'gradle-jdk'), this.java + '\n');
    } catch (error) {
      process.stderr.write('prevue: could not save warmup preferences — ' + error + '\n');
    }
    const existing = await this.launcher.seats.anyRepoServers(repoKey(this.repo));
    const { stop, others } = warmupServers(existing, this.module, this.variant, this.launcher.root, this.file);
    for (const port of stop) await this.launcher.restart(port, repoKey(this.repo));
    for (const port of stop) await this.launcher.awaitExit(port);
    const data = objectOf(read(this.out));
    const result: Data = {
      ok: true, classpath: this.out, module: data.project, variant: data.variant, classPath: data.classPath.length,
      resourceApk: !!data.resourceApkPath,
      nextCall: call('start', { classpath: this.out, resourcesFrom: resources, show: this.file }),
      gradleJdk: this.java || null, gradleJdkFrom: this.source,
      gradle: { calls: this.calls, ms: this.ms, runs: this.runs },
    };
    if (resources) result.resourcesClasspath = resources;
    if (stop.length) result.stoppedServers = stop.map(Number);
    if (others.length) {
      result.otherServers = others.map(Number);
      result.note = 'a server from another checkout draws this module with the old dump — it uses the new dump only after that session stops and restarts it';
    }
    return [result, 0];
  }
}
