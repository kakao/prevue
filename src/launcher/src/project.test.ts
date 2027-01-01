import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, normalize } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { call, objectOf, read, repoKey, say } from './common.ts';
import { gradle } from './gradle.ts';
import { gradleWrapper, javaBinary, windows } from './host.ts';
import { buildFingerprint, gradleJdk, jdk, version } from './java.ts';
import { doctor, plan, runtimeMissing } from './plan.ts';
import { dumpPath, dumpWhy, locateModule, pick, settingsModules, stampBuildFiles } from './project.ts';
import { Runtime } from './runtime.ts';
import { copies, toolchain } from './toolchain.ts';
import { dumpFailure, Warmup, warmupServers } from './warmup.ts';
import { Launcher } from './launcher.ts';

let home: string, repo: string, projects: string, file: string;

function write(path: string, content = '') {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, { mode: 0o755 });
  return path;
}

function install(name: string, value: string) {
  const path = join(home, 'java', name);
  write(join(path, 'bin', javaBinary));
  if (windows) write(join(path, 'lib/jvm.cfg'));
  write(join(path, 'release'), 'JAVA_VERSION="' + value + '"');
  return path;
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'prevue-plan-'));
  repo = join(home, 'repository');
  projects = join(home, '.prevue/projects');
  vi.stubEnv('HOME', home);
  if (windows) vi.stubEnv('USERPROFILE', home);
  vi.stubEnv('GRADLE_USER_HOME', join(home, '.gradle'));
  vi.stubEnv('PREVUE_JDK_SEARCH', join(home, 'java/*'));
  vi.stubEnv('PREVUE_JDK', '');
  vi.stubEnv('PREVUE_HOME', join(home, 'isolated'));
  write(join(repo, 'settings.gradle.kts'), 'include("app",\n ":library")');
  write(join(repo, 'library/build.gradle.kts'));
  file = write(join(repo, 'library/src/Card.kt'));
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

it('uses a known Java 21+ server runtime while keeping the independent Gradle 17 selection', () => {
  const old = install('old', '1.8.0_292');
  expect(version(old)).toBe(8);
  const gradle = install('gradle', '17.0.11');
  expect(jdk()).toEqual([gradle, 'old']);
  install('too-old', '20');
  const future = install('untested', '26');
  expect(jdk()).toEqual([future, 'ok']);
  install('current', '25');
  const patch = install('patch', '25.0.5');
  expect(jdk()).toEqual([patch, 'ok']);
  vi.stubEnv('JAVA_HOME', gradle);
  expect(gradleJdk(repo, repo, projects).split('\t')[0]).toBe(gradle);
  vi.stubEnv('PREVUE_JDK', old);
  expect(jdk()).toEqual([old, 'PREVUE_JDK']);
  const sdk = join(home, 'sdk');
  write(join(sdk, 'platforms/android-37/android.jar'));
  vi.stubEnv('ANDROID_SDK_ROOT', sdk);
  vi.stubEnv('ANDROID_HOME', join(home, 'missing'));
  expect(new Runtime().runtimeMissing()).toEqual([old, '8', join(home, 'missing'), 'PREVUE_JDK']);
  vi.stubEnv('ANDROID_HOME', '');
  expect(new Runtime().runtimeMissing()[2]).toBe('');
});

it.runIf(windows)('uses Studio before JAVA_HOME but rejects java.exe shims and reads escaped Gradle paths', () => {
  vi.stubEnv('PREVUE_JDK_SEARCH', '');
  const programFiles = join(home, 'Program Files');
  vi.stubEnv('ProgramFiles', programFiles);
  const studio = join(programFiles, 'Android/Android Studio/jbr');
  write(join(studio, 'bin/java.exe'));
  write(join(studio, 'release'), 'JAVA_VERSION="21"');
  const other = install('other', '25');
  vi.stubEnv('JAVA_HOME', other);
  expect(jdk()).toEqual([other, 'ok']);
  write(join(studio, 'lib/jvm.cfg'));
  expect(jdk()).toEqual([studio, 'ok']);
  write(join(repo, '.gradle/config.properties'), 'java.home=' + studio.replace(/[\\:]/g, '\\$&') + '\r\n');
  expect(gradleJdk(repo, repo, projects).split('\t')[0]).toBe(studio);
  vi.stubEnv('PREVUE_JDK_SEARCH', [studio, other].join(';'));
  expect(jdk()).toEqual([other, 'ok']);
});

it('expands each classpath entry without splitting drive letters and protects lib copies without process data', () => {
  const dist = join(home, 'plugin root');
  write(join(dist, 'server/prevue-env'), 'PREVUE_CP="$DIST/server/app.jar:$HOME/lib/jvm.jar"\r\n');
  expect(toolchain(dist).PREVUE_CP.split(delimiter).map(normalize)).toEqual([join(dist, 'server/app.jar'), join(home, 'lib/jvm.jar')]);
  const root = join(home, '.prevue/toolchain');
  const own = join(root, 'lib-abcd');
  write(join(own, 'a.jar'));
  write(join(root, 'lib-ef', 'b.jar'));
  expect(copies(root, own, new Set(), null)).toMatchObject([
    { path: own, usedBy: ['this plugin'], deletable: false }, { usedBy: [], deletable: false },
  ]);
});

it('converts nested source paths into Gradle tasks independent of native separators', () => {
  write(join(repo, 'feature/ui/build.gradle.kts'));
  const path = write(join(repo, 'feature/ui/src/Card.kt'));
  expect(locateModule(repo, path)).toEqual([':feature:ui', null]);
});

it.runIf(windows)('only supplies an SDK directory when Gradle has no explicit ANDROID_HOME', () => {
  const sdk = join(home, 'Local SDK');
  const jar = write(join(sdk, 'platforms/android-37/android.jar'));
  vi.stubEnv('ANDROID_HOME', '');
  vi.stubEnv('ANDROID_SDK_ROOT', jar);
  expect(gradle(repo, [], '').options.env.ANDROID_HOME).toBeFalsy();
  vi.stubEnv('ANDROID_SDK_ROOT', sdk);
  expect(gradle(repo, [], '').options.env.ANDROID_HOME).toBe(sdk);
  vi.stubEnv('ANDROID_HOME', 'explicit');
  expect(gradle(repo, [], '').options.env.ANDROID_HOME).toBe('explicit');
});

it.runIf(windows)('rejects arguments that can escape the batch wrapper quoting', () => {
  for (const arg of ['" & echo bad & "', 'foo\r\nbar']) {
    expect(() => gradle(repo, [arg], '')).toThrow('Windows Gradle arguments');
  }
});

it('selects the daemon that built the module and only forgets a JDK failure after a build change', () => {
  const older = install('older', '17'), recent = install('recent', '21');
  vi.stubEnv('JAVA_HOME', recent);
  const dir = join(home, '.gradle/daemon/9.6.1');
  write(join(repo, 'gradle/wrapper/gradle-wrapper.properties'), 'distributionUrl=gradle-9.6.1-bin.zip');
  const log = (pid: number, java: string, date: string, cwd: string) => write(join(dir, 'daemon-' + pid + '.out.log'),
    'DefaultDaemonContext[javaHome=' + java + ',javaVersion=21]\n' + date +
    'T00:00:00.000+0000 [DEBUG] Received command: Build{id=1, currentDir=' + cwd + '}');
  log(2, older, '2025-01-01', windows ? repo.toUpperCase().replaceAll('\\', '/') + '/library' : repo);
  log(3, recent, '2025-01-03', repo);
  log(4, recent, '2025-01-02', repo + '-other');
  const marker = write(join(repo, 'build/kotlin/compileDebugKotlin/cacheable/last-build.bin'));
  const compiled = new Date('2025-01-02T12:00:00Z');
  utimesSync(marker, compiled, compiled);
  expect(gradleJdk(repo, repo, projects).split('\t')[0]).toBe(older);
  write(join(projects, repoKey(repo), 'warmup-runs.jsonl'),
    JSON.stringify({ gradleJdk: older, jdkFailed: true, buildFiles: buildFingerprint(repo) }));
  expect(gradleJdk(repo, repo, projects).split('\t')[0]).toBe(recent);
  write(join(repo, 'gradle.properties'), 'version=2');
  expect(gradleJdk(repo, repo, projects).split('\t')[0]).toBe(older);
});

it('prefers the stored module mapping and the freshest debug variant, with build file fingerprints', () => {
  expect(settingsModules(repo)).toEqual([':app', ':library']);
  expect(pick(['dev2Debug', 'devDebug', 'devAndroidTestDebug'])).toEqual(['devDebug', 'rule']);
  const folder = join(repo, 'library');
  for (const name of ['devDebug', 'prodDebug', 'release']) {
    write(join(folder, 'build/intermediates/javac', name, 'output'));
  }
  write(join(folder, 'build/kotlin/compileProdDebugKotlinAndroid/cacheable/last-build.bin'));
  const dump = dumpPath(projects, repo, ':ui', 'prodDebug');
  write(dump, JSON.stringify({ schema: 3, project: ':ui', moduleDirs: { ':ui': folder.replaceAll('\\', '/') }, projectClassPath: [] }));
  expect(locateModule(repo, file)).toEqual([':ui', null]);
  stampBuildFiles(dump, repo);
  const [out, code] = plan(repo, ':ui', file, true, '/java\thistory', projects);
  expect(code).toBe(0);
  expect(out).toMatchObject({ classpath: dump, variant: 'prodDebug', variantChosenBy: 'fresh' });
  write(join(folder, 'build.gradle.kts'));
  expect(dumpWhy(dump)).toBe('');
  write(join(folder, 'build.gradle.kts'), 'version = 2');
  expect(dumpWhy(dump)).toContain('library/build.gradle.kts');
  expect(plan(repo, ':ui', file, true, '', projects)[0]).toMatchObject({ dumpOutdated: dump, classpath: null });
});

it('reuses an app dump only while the library output still exists', () => {
  write(join(repo, 'app/build/intermediates/processed_res/debug/processResources/resources.ap_'));
  const output = write(join(repo, 'library/build/compiled.jar'));
  const app = dumpPath(projects, repo, ':app', 'debug');
  write(app, JSON.stringify({ schema: 3, project: ':app', classPath: [output] }));
  const result = () => plan(repo, ':library', file, true, '', projects)[0];
  expect(result()).toMatchObject({ classpath: app, host: ':app', ok: true });
  rmSync(output);
  expect(result()).toMatchObject({ classpath: null, resourcesFrom: ':app', ok: false });
});

it('recognizes the Codex sandbox settings copied from doctor for a home path with spaces', () => {
  const profile = join(home, windows ? 'User [Work]' : 'User "Work" [1]');
  const env = { HOME: windows ? home : profile, USERPROFILE: profile, CODEX_SANDBOX_NETWORK_DISABLED: '1' };
  const check = () => doctor({}, 0, false, '', file, '', false, '', env)[0];
  const { ask, sandbox } = check();
  const settings = ask.split('```toml')[1].split('```')[0].trim();
  const roots = JSON.parse(settings.split('writable_roots = ')[1]);
  expect(roots.map(normalize)).toEqual([join(profile, '.prevue')]);
  write(sandbox.config, settings);
  const restart = check();
  expect(restart.sandbox).toMatchObject({ configured: true, restartNeeded: true });
  expect(restart.ask).toBeUndefined();
});

it.runIf(windows)('distinguishes quoted native Codex roots from commented paths', () => {
  const env = { HOME: home, USERPROFILE: 'C:\\Users\\Example Name', CODEX_HOME: home, CODEX_SANDBOX_NETWORK_DISABLED: '1' };
  const root = 'c:\\users\\example name\\.prevue';
  const configured = (roots: string) => {
    write(join(home, 'config.toml'), `[sandbox_workspace_write]\nnetwork_access = true\nwritable_roots = [${roots}]\n`);
    return doctor({}, 0, false, '', file, '', false, '', env)[0].sandbox.configured;
  };
  expect(configured(`"C:/other" # ${JSON.stringify(root)}\n`)).toBe(false);
  expect(configured(JSON.stringify(join(home, '.prevue')))).toBe(false);
  expect(configured(JSON.stringify(root))).toBe(true);
  expect(configured(`'${root}'`)).toBe(true);
});

it('reports both approvals, running preparation and unavailable runtime without starting a server', () => {
  const [input, rc] = plan(repo, ':library', file, false, '', projects);
  const [missing] = doctor(input, rc, false, '', file, '', false, '', {});
  expect(missing).toMatchObject({ missing: ['toolchain', 'dump', 'server'], nextCall: call('setup'), thenCall: input.nextCall });
  expect(missing.ask).toBe(say('toolchain-dump') + ' ' + say('proceed'));
  const [running] = doctor(input, rc, false, '', file, '', false, '', {}, [], [], '', '', '', '',
    [{ command: 'setup' }, { command: 'warmup' }]);
  expect(running).toMatchObject({ missing: ['preparing', 'server'], nextCall: call('show', { target: file }) });
  expect(running.ask).toBeUndefined();
  expect(runtimeMissing('/java', '17', '/sdk').missing).toEqual(['jdk', 'sdk']);
  const [blocked] = doctor(input, rc, false, '', file, '', true, 'blocked', {}, [], [], '/java', '17');
  expect(blocked.missing).toEqual(['toolchain', 'dump', 'network']);
  expect(blocked.nextCall).toBeUndefined();
});

it('restarts only servers for this app and installation, including stale resources across variants', () => {
  function server(port: string, root: string, variant: string, stale?: object) {
    return port + '\t' + JSON.stringify({ root, module: ':app', modules: [':app', ':library'], variant, stale });
  }
  const rows = [server('1', repo, 'debug'), server('2', repo, 'devDebug'), server('3', repo, 'devDebug', { resources: [] }),
    server('4', '/other', 'debug')];
  expect(warmupServers(rows, ':library', 'debug', repo, file)).toEqual({ stop: ['1', '3'], others: ['4'] });
  const [out] = doctor({ module: ':library', classpath: '/dump', resourcesFrom: ':app', resourcesClasspath: '/app' },
    0, true, '', file, ':app', false, '', {}, [':app', ':library'], ['resources']);
  expect(out.nextCall).toEqual(call('warmup', { file, resourcesFrom: ':app' }));
  expect(out.ask).toBeUndefined();
});

it('keeps an explicit variant and asks which KMP host to use when ambiguous', () => {
  const log = read(join(import.meta.dirname, '../../../tests/cli/fixtures/gradle-variant-missing.txt'));
  expect(dumpFailure(log, ':library', 'debug', false).retry).toBe('demoDebug');
  expect(dumpFailure(log, ':library', 'debug', true).retry).toBe('');
  const error = '* What went wrong:\n> :library is a KMP module — it is drawn from the dump of the Android app module ' +
    '— apps that include it: :one [demoDebug] :two [debug]';
  expect(dumpFailure(error, ':library', 'androidMain', false).response.options).toEqual([':one', ':two']);
  expect(dumpFailure(error, ':library', 'androidMain', false, 'one').host).toEqual([':one', 'demoDebug']);
});

it('runs a combined dump once, persists the selected Java and records the next start arguments', async () => {
  const java = install('gradle', '17');
  vi.stubEnv('JAVA_HOME', java);
  write(join(repo, 'app/build/intermediates/javac/devDebug/output'));
  if (windows) write(join(repo, gradleWrapper), '@echo off\r\nnode wrapper.cjs %*\r\n');
  write(join(repo, windows ? 'wrapper.cjs' : gradleWrapper), `#!/usr/bin/env node
const fs = require('node:fs');
const values = Object.fromEntries(process.argv.filter(word => word.startsWith('-Dprevue.')).map(word => word.slice(9).split('=')));
for (const index of [0, 1]) {
  const project = values['project.' + index], variant = values['variant.' + index];
  fs.writeFileSync(values['out.' + index], JSON.stringify({
    schema: 3, project, variant, classPath: [], resourceApkPath: index ? '/app.apk' : '',
  }));
}
fs.writeFileSync(values.timing, JSON.stringify({ graphTasks: 12 }));
`);
  const launcher = new Launcher({ cwd: repo });
  vi.spyOn(launcher.seats, 'anyRepoServers').mockResolvedValue([]);
  const primary = join(projects, repoKey(repo), 'dump with spaces & %PATH% !test! (copy).json');
  const warmup = new Warmup(launcher, { file, resourcesFrom: ':app', variant: 'debug', out: primary });
  const [result, code] = await warmup.run();
  const app = dumpPath(projects, repo, ':app', 'devDebug');
  expect(code).toBe(0);
  expect(result).toMatchObject({ gradle: { calls: 1 }, nextCall: call('start', { classpath: primary, resourcesFrom: app, show: file }) });
  expect(objectOf(read(warmup.runs))).toMatchObject({ targets: [':library/debug', ':app/devDebug'], tasks: { graphTasks: 12 } });
  expect(read(join(dirname(warmup.runs), 'gradle-jdk')).trim()).toBe(java);
  expect(dumpWhy(primary)).toBe('');
});
