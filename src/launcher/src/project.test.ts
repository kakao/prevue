import { existsSync, globSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, normalize, sep } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { call, objectOf, read, repoKey, say } from './common.ts';
import { gradle } from './gradle.ts';
import { gradleWrapper, javaBinary, windows } from './host.ts';
import { buildFingerprint, gradleJdk, jdk, jdkError, version } from './java.ts';
import { doctor, plan, runtimeMissing } from './plan.ts';
import { dumpPath, dumpWhy, locateModule, pick, pickFresh, remember, resourceVariant, settingsModules, stampBuildFiles } from './project.ts';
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
  write(dump, JSON.stringify({ schema: 4, project: ':ui', moduleDirs: { ':ui': folder.replaceAll('\\', '/') }, projectClassPath: [] }));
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
  write(app, JSON.stringify({ schema: 4, project: ':app', classPath: [output] }));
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
  const log = read(join(import.meta.dirname, '../../../tests/client/fixtures/gradle-variant-missing.txt'));
  expect(dumpFailure(log, ':library', 'debug', false).retry).toBe('demoDebug');
  expect(dumpFailure(log, ':library', 'debug', true).retry).toBe('');
  const error = '* What went wrong:\n> :library is a KMP module — it is drawn from the dump of the Android app module ' +
    '— apps that include it: :one [demoDebug] :two [debug]';
  expect(dumpFailure(error, ':library', 'androidMain', false).response.options).toEqual([':one', ':two']);
  expect(dumpFailure(error, ':library', 'androidMain', false, 'one').host).toEqual([':one', 'demoDebug']);
});

it('runs a combined dump once, persists the selected Java and records the next start arguments', async () => {
  const launcher = simulatedBuild();
  const java = process.env.JAVA_HOME!;
  write(join(repo, 'app/build/intermediates/javac/devDebug/output'));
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

function saveDump(project: string, variant = 'debug', extra: object = {}) {
  return write(dumpPath(projects, repo, project, variant), JSON.stringify({ schema: 4, project, variant, ...extra }));
}

function apk(module: string, variant = 'debug') {
  return write(join(repo, module, 'build/intermediates/linked_resources_binary_format', variant, 'process/resources.ap_'));
}

function compile(module: string, suffix: string, seconds: number) {
  const marker = write(join(repo, module, 'build/kotlin/compile' + suffix, 'cacheable/last-build.bin'));
  utimesSync(marker, seconds, seconds);
}

it('locates the nearest nested build, excluding root builds, comments and includeBuilds', () => {
  write(join(repo, 'build.gradle.kts'));
  write(join(repo, 'library/src/build.gradle'));
  expect(locateModule(repo, file)).toEqual([':library:src', null]);
  rmSync(join(repo, 'settings.gradle.kts'));
  write(join(repo, 'settings.gradle'), "include 'app',\n ':ui:core'\n// include ':old'\n/* include ':test' */\nincludeBuild('tools')");
  const choices = [':app', ':ui:core'];
  expect(settingsModules(repo)).toEqual(choices);
  expect(locateModule(repo, join(repo, 'Other.kt'))).toEqual(['', expect.objectContaining({ modules: choices })]);
  expect(locateModule(repo, '', true)[1]).toMatchObject({
    options: choices, ask: say('choose-module'), nextCall: call('warmup', { project: repo }, 'module', choices),
  });
});

it('uses default flavors, filters tests and chooses the newest debug compile across plugin layouts', () => {
  const names = ['dev2ChinaDebug', 'devChinaDebug', 'devBetaDebug', 'release', 'aUnitTestDebug', 'aAndroidTestDebug'];
  expect(pick(names)).toEqual(['devBetaDebug', 'rule']);
  expect(pick(names, { flavors: ['dev2', 'china'], buildType: 'debug' })).toEqual(['dev2ChinaDebug', 'isDefault']);
  expect(pick(['release', 'fooUnitTestDebug'])).toEqual(['', '']);
  expect(pick(['androidMain'])).toEqual(['androidMain', 'rule']);
  compile('app', 'ReleaseKotlin', 50);
  for (const [index, suffix] of ['Dev2ChinaDebugKotlinAndroid', 'DevChinaDebugKotlin', 'DevBetaDebug'].entries()) {
    compile('app', suffix, 10 + index);
    expect(pickFresh(join(repo, 'app'), names)).toEqual({ variant: names[index], time: (10 + index) * 1000 });
  }
});

it('uses recorded defaults only before observing variants, and asks if only release builds exist', () => {
  const inspect = () => plan(repo, ':library', file, true, '', projects);
  expect(inspect()[0]).toMatchObject({ variant: 'debug', variantChosenBy: 'assumed', classpath: null });
  const path = saveDump(':library', 'demoDebug', {
    variantsKnown: ['debug', 'demoDebug'], defaultHint: { buildType: 'debug', flavors: ['demo'] },
  });
  expect(inspect()[0]).toMatchObject({ variantChosenBy: 'isDefault', classpath: path, ok: true });
  write(join(repo, 'app/build/intermediates/classes/otherDebug/output'));
  expect(inspect()[0]).toMatchObject({
    variantsObservedFrom: ':app', variantChanged: { from: ['demoDebug'] }, variant: 'otherDebug', classpath: null,
  });
  write(join(repo, 'library/build/intermediates/javac/release/output'));
  expect(inspect()).toEqual([expect.objectContaining({
    need: 'choose', nextCall: call('warmup', { file, project: repo }, 'variant', ['release']),
  }), 2]);
});

it('checks the output of each Kotlin compilation before reusing a dump after an external build', () => {
  const jar = write(join(repo, 'library/build/output.jar'));
  const marker = write(join(repo, 'app/build/META-INF/app.kotlin_module'));
  for (const path of [jar, marker]) utimesSync(path, 10, 10);
  const sourceFingerprints = Object.fromEntries([jar, marker].map(path => [path, { marker: path, stamp: '10000000000' }]));
  const dump = saveDump(':library', 'debug', { sourceFingerprints });
  stampBuildFiles(dump, repo);
  expect(dumpWhy(dump)).toBe('');
  utimesSync(jar, 9, 9);
  expect(dumpWhy(dump)).toContain('Kotlin outputs changed');
  utimesSync(jar, 10, 10);
  rmSync(marker);
  expect(dumpWhy(dump)).toContain('Kotlin outputs changed');
});

it('invalidates unreadable, obsolete and cleaned dumps and checks new, deleted and mid-build settings', () => {
  const own = write(join(repo, 'library/build/output.jar'));
  const dump = () => saveDump(':library', 'debug', { projectClassPath: [own, file] });
  const path = dump();
  expect(dumpWhy(write(path, 'not JSON'))).toBe('unreadable');
  expect(dumpWhy(write(path, '{"schema":3}'))).toContain('schema');
  dump();
  utimesSync(path, 10, 10);
  expect(dumpWhy(path)).toContain('library/build.gradle.kts');
  stampBuildFiles(path, repo, 100);
  expect(dumpWhy(path)).toContain('settings.gradle.kts');
  stampBuildFiles(path, repo);
  expect(dumpWhy(path)).toBe('');
  const catalog = write(join(repo, 'gradle/libs.versions.toml'));
  expect(dumpWhy(path)).toContain('libs.versions.toml');
  stampBuildFiles(path, repo);
  rmSync(catalog);
  expect(dumpWhy(path)).toContain('libs.versions.toml');
  rmSync(own);
  expect(dumpWhy(path)).toContain('outputs');
  expect(plan(repo, ':library', file, true, '', projects)[0]).toMatchObject({
    dumpOutdated: path, why: expect.stringContaining('outputs'), nextCall: call('warmup', { file, project: repo }),
  });
});

it('requires new fingerprints only for dumps covering included KMP modules', () => {
  const settings = write(join(repo, 'components/settings.gradle.kts'));
  const build = write(join(repo, 'custom/widget/build.gradle.kts'));
  const moduleDirs = { ':widgets': join(repo, 'local/widgets') };
  const local = { moduleDirs, kmpSourceRoots: { ':widgets': [] } };
  const included = { moduleDirs, kmpSourceRoots: { ':custom:widget': [] } };
  expect(dumpWhy(saveDump(':library', 'debug', local))).toBe('');
  const old = saveDump(':app', 'debug', included);
  stampBuildFiles(old, repo);
  expect(dumpWhy(old)).toContain('included build');
  const path = saveDump(':app', 'debug', { ...included, includedBuildFiles: [settings, build] });
  expect(dumpWhy(path)).toContain('fingerprints');
  for (const changed of [settings, build]) {
    stampBuildFiles(path, repo);
    expect(dumpWhy(path)).toBe('');
    write(changed, 'updated');
    utimesSync(changed, 1, 1);
    expect(dumpWhy(path)).toContain(changed.slice(repo.length + 1).replaceAll(sep, '/'));
  }
  stampBuildFiles(path, repo);
  rmSync(settings);
  expect(dumpWhy(path)).toContain('components/settings.gradle.kts');
});

it.each(['classPath', 'compileClassPath', 'moduleCompileClassPaths'])('rejects one missing JAR in %s', key => {
  const jar = write(join(home, '.gradle/cache/first.jar'));
  const jars = [jar, write(join(home, '.gradle/cache/second.jar'))];
  const dump = saveDump(':library', 'debug', {
    projectClassPath: [file], [key]: key === 'moduleCompileClassPaths' ? { ':shared': jars } : jars,
  });
  expect(dumpWhy(dump)).toBe('');
  rmSync(jar);
  const [input, code] = plan(repo, ':library', file, true, '', projects);
  const [result] = doctor(input, code, false, '', file, '', false, '', {});
  expect(result).toMatchObject({
    missing: ['dump', 'server'], why: expect.stringContaining(jar), dumpOutdated: dump,
    nextCall: call('warmup', { file, project: repo }), ask: expect.any(String),
  });
  write(jar);
  expect(dumpWhy(dump)).toBe('');
});

it('checks the dependency dump chosen by the host variant before falling back to the app', () => {
  apk('app', 'prodDebug');
  write(join(repo, 'app/build/intermediates/classes/prodDebug/output'));
  write(join(repo, 'library/build/intermediates/classes/debug/output'));
  const output = write(join(repo, 'library/build/compiled.jar'));
  saveDump(':app', 'prodDebug', { classPath: [output] });
  const dependency = saveDump(':library', 'prodDebug', { compileClassPath: [join(home, 'missing.jar')] });
  const inspect = () => plan(repo, ':library', file, true, '', projects)[0];
  expect(inspect()).toMatchObject({
    dumpOutdated: dependency, classpath: null,
    nextCall: call('warmup', { file, project: repo, module: ':library', variant: 'prodDebug', resourcesFrom: ':app' }),
  });
  rmSync(dependency);
  expect(inspect()).toMatchObject({ ok: true, host: ':app' });
});

it('marks the selected resource provider as outdated when its JAR disappears', () => {
  apk('app');
  saveDump(':library');
  const app = saveDump(':app', 'debug', { classPath: [join(home, 'gone.jar')] });
  expect(plan(repo, ':library', file, true, '', projects)[0]).toMatchObject({
    dumpOutdated: app, resourcesClasspath: null, nextCall: call('warmup', { file, project: repo, resourcesFrom: ':app' }),
  });
});

it('narrows available resource apps using positive and unknown evidence and ignores obsolete choices', () => {
  write(join(repo, 'settings.gradle.kts'), 'include(":app", ":watch", ":library", ":empty")');
  apk('app');
  apk('watch');
  write(join(repo, 'empty/build/intermediates/processed_res/debug/other.txt'));
  const inspect = () => plan(repo, ':library', file, true, '', projects)[0];
  const choices = [':app', ':watch'];
  const choose = { nextCall: call('warmup', { file, project: repo }, 'resourcesFrom', choices) };
  const held = [write(join(repo, 'library/build/output.jar'))];
  expect(inspect()).toMatchObject(choose);
  saveDump(':app', 'debug', { projectClassPath: held });
  expect(inspect()).toMatchObject(choose);
  saveDump(':watch', 'debug', { projectClassPath: held });
  expect(inspect()).toMatchObject(choose);
  remember(join(projects, repoKey(repo)), ':library', ':watch');
  expect(inspect()).toMatchObject({ resourcesFrom: ':watch', resourcesFromBy: 'remembered' });
  saveDump(':watch');
  expect(inspect()).toMatchObject({ resourcesFrom: ':app', resourcesFromBy: 'contains' });
  remember(join(projects, repoKey(repo)), ':library', ':gone');
  saveDump(':app');
  expect(inspect()).toMatchObject(choose);
});

it('prefers a module dump to a host and selects resources using the host variant', () => {
  const path = write(join(repo, 'library/build/output.jar'));
  apk('app', 'prodDebug');
  write(join(repo, 'app/build/intermediates/classes/prodDebug/output'));
  write(join(repo, 'library/build/intermediates/classes/debug/output'));
  expect(resourceVariant(repo, ':app', 'debug')).toBe('prodDebug');
  const inspect = () => plan(repo, ':library', file, true, '', projects)[0];
  const app = saveDump(':app', 'prodDebug', { classPath: [path] });
  saveDump(':library', 'oldDebug');
  expect(inspect()).toMatchObject({ host: ':app', classpath: app });
  expect(inspect()).not.toHaveProperty('variantChanged');
  const library = saveDump(':library');
  expect(inspect()).toMatchObject({ ok: true, nextCall: call('start', { classpath: library, resourcesFrom: app, show: file }) });
  expect(plan(repo, ':app', '', true, '', projects)[0]).toMatchObject({ ok: true, moduleHasResourceApk: true });
  expect(plan(repo, ':app', '', false, '', projects)[1]).toBe(1);
});

it('checks every skill JSON example against the corresponding first doctor call', () => {
  const module = ':feature:foryou:impl';
  write(join(repo, 'settings.gradle.kts'), 'include(":app",":feature:foryou:impl")');
  write(join(repo, 'feature/foryou/impl/build/intermediates/classes/demoDebug/output'));
  compile('feature/foryou/impl', 'DemoDebugKotlin', 100);
  apk('app', 'demoDebug');
  let count = 0;
  for (const path of globSync(join(import.meta.dirname, '../../../skills-src/*/*.md'))) {
    for (const [, prefix, text] of read(path).matchAll(/^(>?[ \t]*)\x60{3}json\n(.*?)^\1\x60{3}/gms)) {
      const sample = JSON.parse(text.split('\n').map(line => line.slice(prefix.length)).join('\n'));
      const source = sample.nextCall.arguments.file;
      const [input, code] = plan(repo, module, source, true, '', projects);
      const [out] = doctor(input, code, false, '', source, '', false, '', {});
      delete out.nextCall.arguments.project;
      expect(out, path).toMatchObject(sample);
      expect(out.nextCall, path).toEqual(sample.nextCall);
      count++;
    }
  }
  expect(count).toBeGreaterThan(0);
});


it('prioritizes runtime problems over choices, preserving repository, network and hosted server outcomes', () => {
  const input = { module: ':library', need: 'choose', choose: ['variant'], variantsObserved: ['release'] };
  const inspect = (jdk: string, sdk: string, alive = false, blocked = false, data: object = input) =>
    doctor(data, 2, alive, '', file, ':app', blocked, 'unreachable', {}, [':app', ':library'], [], jdk, jdk ? '17' : '', sdk);
  for (const [jdk, sdk] of [['/jdk', ''], ['', '/sdk'], ['/jdk', '/sdk']]) {
    const error = runtimeMissing(jdk, jdk ? '17' : '', sdk);
    const [out, code] = inspect(jdk, sdk);
    expect(code).toBe(1);
    expect(out).toMatchObject({
      tell: error.tell, missing: [...error.missing, 'dump', 'server'], nextCall: call('doctor', { file }),
    });
    for (const name of ['need', 'choose', 'ask']) expect(out).not.toHaveProperty(name);
    if (jdk) expect(error).toMatchObject({ jdk, jdkVersion: '17', error: expect.stringContaining('Java 17') });
    if (sdk) expect(error).toMatchObject({ sdk, error: expect.stringContaining('android.jar') });
    expect(inspect(jdk, sdk, false, false, { error: 'no repo' })).toEqual([
      { ok: false, error: 'no repo', server: false, missing: ['server'] }, 2,
    ]);
    const [blocked] = inspect(jdk, sdk, false, true);
    expect(blocked).toMatchObject({ error: 'unreachable', missing: ['dump', 'network'], tell: say('network') });
    expect(blocked).not.toHaveProperty('nextCall');
    expect(inspect(jdk, sdk, true)).toEqual([{
      ok: true, module: ':library', variantsObserved: ['release'], missing: [], server: true, nextCall: call('show', { target: file }),
    }, 0]);
  }
  expect(runtimeMissing('/missing', '', '', 'none').tell).toContain(say('jdk-searched'));
  expect(runtimeMissing('/missing').error).toBe('No java at /missing/bin/java');
});

it('requests sandbox configuration, then asks only for a restart once both settings are present', () => {
  const env = { HOME: home, CODEX_SANDBOX_NETWORK_DISABLED: '1', CODEX_HOME: join(home, 'custom') };
  const inspect = () => doctor({ classpath: '/dump' }, 0, true, '', file, '', false, '', env)[0];
  const config = join(env.CODEX_HOME, 'config.toml');
  write(config, '[other]\nwritable_roots = ["~/.prevue"]\nnetwork_access = true');
  expect(inspect()).toMatchObject({
    ask: say('sandbox', { config, root: join(home, '.prevue') }), sandbox: { configured: false }, missing: ['sandbox'],
  });
  for (const section of [
    '[sandbox_workspace_write]\nwritable_roots = [\n "~/.prevue/"\n]\nnetwork_access = true\n[other]',
    'sandbox_workspace_write.writable_roots = ["' + home + '/.prevue"]\nsandbox_workspace_write.network_access = true',
  ]) {
    write(config, section);
    expect(inspect()).toMatchObject({ sandbox: { configured: true, restartNeeded: true }, tell: say('sandbox-restart') });
    expect(inspect()).not.toHaveProperty('ask');
  }
});

it('asks once for the selected resources and setup, or only for approval when choices are empty', () => {
  const options = [':app', ':watch'];
  const warmup = call('warmup', { file }, 'resourcesFrom', options);
  const inspect = (input: object, code = 1) => doctor(input, code, false, '', file, '', false, '', {});
  for (const toolchain of [true, false]) {
    const [out, code] = inspect({ toolchain, need: 'choose', nextCall: warmup }, 2);
    expect(code).toBe(2);
    expect(out).toMatchObject({
      ask: say('choose-app') + ' ' + say(toolchain ? 'dump' : 'toolchain-dump'),
      options, ...(toolchain ? { nextCall: warmup } : { nextCall: call('setup'), thenCall: warmup }),
    });
  }
  expect(inspect({ choose: ['module'], modules: [] })[0].ask).toBe(say('dump') + ' ' + say('proceed'));
  expect(inspect({ classpath: '/dump', toolchain: false })[0]).toMatchObject({
    ask: say('toolchain') + ' ' + say('proceed'), nextCall: call('setup'), thenCall: call('show', { target: file }),
  });
  for (const change of [{ variantChanged: { from: ['old'] } }, { dumpOutdated: '/dump' }]) {
    expect(inspect(change)[0].ask).toBe(say('dump-changed') + ' ' + say('proceed'));
  }
});

it('ignores unrelated stale servers and only refreshes resources silently after a successful build', () => {
  const ready = { module: ':library', classpath: '/dump', nextCall: call('start', { classpath: '/dump' }) };
  const inspect = (stale: string[], lastRuns: object[] = [], modules = [':library'], extra = {}) =>
    doctor({ ...ready, ...extra }, 0, true, '', file, ':app', false, '', {}, modules, stale, '', '', '', '', [], lastRuns)[0];
  expect(inspect(['resources'])).not.toHaveProperty('ask');
  expect(inspect(['resources', 'build']).ask).toBe(say('dump-resources') + ' ' + say('proceed'));
  expect(inspect(['build']).ask).toBe(say('dump-changed') + ' ' + say('proceed'));
  const failed = { command: 'warmup', outcome: 'Failed' };
  expect(inspect(['resources'], [failed])).toMatchObject({ lastRun: failed, ask: expect.stringContaining(say('dump-resources')) });
  expect(inspect(['resources'], [], [':app'])).toMatchObject({
    server: false, missing: ['server'], nextCall: call('show', { target: file }),
  });
  expect(inspect(['resources'], [], [':library'], { toolchain: false })).toMatchObject({
    nextCall: call('setup'), thenCall: call('warmup', { file }),
  });
  const nextCall = call('warmup', { file }, 'resourcesFrom', [':watch']);
  expect(inspect([], [{ ...failed, nextCall }], [':app'])).toMatchObject({ nextCall, options: [':watch'] });
});

it('ranks supported Java releases and validates SDK platforms independently of runtime discovery', () => {
  const search = process.env.PREVUE_JDK_SEARCH!;
  write(join(home, 'java/unknown/bin', javaBinary));
  if (windows) write(join(home, 'java/unknown/lib/jvm.cfg'));
  expect(jdk()).toEqual([search, 'none']);
  const future = install('future', '26.0.1');
  install('newer', '27');
  expect(jdk()[0]).toBe(future);
  const current = install('current', '21.0.10');
  install('earlier', '21.0.9');
  expect(jdk()[0]).toBe(current);
  const override = join(home, 'missing');
  vi.stubEnv('PREVUE_JDK', override);
  vi.stubEnv('ANDROID_HOME', '');
  vi.stubEnv('ANDROID_SDK_ROOT', '');
  if (windows) vi.stubEnv('LOCALAPPDATA', join(home, 'AppData/Local'));
  const sdk = join(home, windows ? 'AppData/Local/Android/Sdk' : 'Library/Android/sdk');
  write(join(sdk, 'platforms/android-36/optional.jar'));
  expect(new Runtime().runtimeMissing()).toEqual([override, '', sdk, 'PREVUE_JDK']);
  write(join(sdk, 'platforms/android-37/android.jar'));
  vi.stubEnv('PREVUE_JDK', join(home, 'java/unknown'));
  expect(new Runtime().runtimeMissing().slice(0, 3)).toEqual(['', '', '']);
});

it('selects Gradle Java from project preferences, shell, PATH and server in order', () => {
  const local = install('local:java', '17'), shell = install('shell', '18'), idea = install('idea', '19');
  const config = install('config', '20'), server = install('server', '21');
  const selected = () => gradleJdk(repo, repo, projects).split('\t')[0];
  vi.stubEnv('JAVA_HOME', '');
  vi.stubEnv('PATH', join(home, 'bin'));
  expect(selected()).toBe(server);
  write(join(home, 'bin/java'), '#!/bin/sh\necho "    java.home = ' + local + '" >&2');
  expect(selected()).toBe(local);
  vi.stubEnv('JAVA_HOME', shell);
  expect(selected()).toBe(shell);
  write(join(repo, 'gradle.properties'), 'org.gradle.java.home=' + config);
  expect(selected()).toBe(config);
  const path = write(join(repo, '.idea/gradle.xml'), '<option name="gradleJvm" value="#JAVA_HOME"/>');
  expect(selected()).toBe(shell);
  write(path, '<option name="gradleJvm" value="' + idea + '"/>');
  expect(selected()).toBe(idea);
  write(join(repo, '.gradle/config.properties'), 'java.home=' + local.replace(':', '\\:'));
  expect(selected()).toBe(local);
  write(join(projects, repoKey(repo), 'gradle-jdk'), server);
  expect(selected()).toBe(server);
});

it('avoids the failed major across installations until a successful run and reports exhausted fallbacks', () => {
  const java = install('primary', '21'), other = install('other', '21.0.2');
  vi.stubEnv('JAVA_HOME', java);
  const failed = JSON.stringify({ gradleJdk: other, jdkFailed: true, buildFiles: buildFingerprint(repo) });
  const path = write(join(projects, repoKey(repo), 'warmup-runs.jsonl'), failed);
  expect(gradleJdk(repo, repo, projects)).toContain('no JDK of another version');
  install('too-old', '11');
  const fallback = install('fallback', '17');
  expect(gradleJdk(repo, repo, projects).split('\t')[0]).toBe(fallback);
  write(path, failed + '\n' + JSON.stringify({ ok: true, gradleJdk: other }));
  expect(gradleJdk(repo, repo, projects).split('\t')[0]).toBe(java);
  for (const reason of ['Inconsistent JVM-target compatibility', 'Unsupported class file major version 72',
    'compiled by a more recent version of the Java Runtime', 'requires at least JVM runtime version',
    'Unknown Kotlin JVM target', 'Gradle requires JVM 17 or later', 'Android Gradle plugin requires Java']) {
    expect(jdkError(reason)).toBe(true);
  }
  expect(jdkError('Could not resolve project dependencies')).toBe(false);
});


function simulatedBuild(mode = 'normal') {
  vi.stubEnv('JAVA_HOME', install('build', '21'));
  vi.stubEnv('GRADLE_TEST_MODE', mode);
  write(join(home, 'compile.jar'));
  if (windows) write(join(repo, gradleWrapper), '@echo off\r\nnode wrapper.cjs %*\r\n');
  write(join(repo, windows ? 'wrapper.cjs' : gradleWrapper), `#!/usr/bin/env node
const fs = require('node:fs');
const mode = process.env.GRADLE_TEST_MODE;
const values = Object.fromEntries(process.argv.filter(word => word.startsWith('-Dprevue.')).map(word => {
  const cut = word.indexOf('=');
  return [word.slice(9, cut), word.slice(cut + 1)];
}));
function fail(reason) {
  console.error('* What went wrong:');
  console.error('> ' + reason);
  process.exit(1);
}
if (mode === 'combined-error' && values['out.1']) fail('cannot combine');
if (mode === 'jdk') fail('Unsupported class file major version 70');
const now = Date.now();
fs.writeFileSync(values.timing, JSON.stringify({ initAt: now - 15, settingsAt: now - 10, configuredAt: now - 6,
  graphAt: now - 3, dumpedAt: now - 1, graphTasks: 12, fromCache: 7, ran: 5 }));
for (const index of [0, 1]) {
  const project = values['project.' + index], variant = values['variant.' + index];
  if (!project) continue;
  if (variant === 'androidMain') fail(':library is a KMP module — it is drawn from the dump of the Android app module ' +
    '— apps that include it: ' + mode);
  if (mode === 'retry' && variant === 'debug') fail('debug variant candidates: demoDebug');
  if (mode === 'missing' || (mode === 'missing-app' && project === ':app')) continue;
  if (mode === 'empty') { fs.writeFileSync(values['out.' + index], ''); continue; }
  fs.writeFileSync(values['out.' + index], JSON.stringify({
    schema: mode === 'obsolete' ? 3 : 4, project, variant, classPath: mode === 'incomplete' ? undefined : [],
    compileClassPath: mode === 'no-compile' ? [] : [process.env.HOME + '/compile.jar'],
    moduleDirs: mode === 'relocated' ? { ':app': process.env.HOME + '/repository/custom' } : undefined,
    resourceApkPath: (project === ':app' && mode !== 'no-apk') || mode === 'own' || mode === 'incomplete' ? '/app.apk' : '',
  }));
}
`);
  const launcher = new Launcher({ cwd: repo });
  vi.spyOn(launcher.seats, 'anyRepoServers').mockResolvedValue([]);
  return launcher;
}

it('falls back after a failed combined dump and fingerprints both outputs before restarting only affected servers', async () => {
  const launcher = simulatedBuild('combined-error');
  write(join(repo, 'app/build/intermediates/classes/demoDebug/output'));
  const server = (port: number, root = launcher.root, module = ':library', variant = 'debug') =>
    port + '\t' + JSON.stringify({ root, module, variant });
  vi.mocked(launcher.seats.anyRepoServers).mockResolvedValue([
    server(1), server(2, '/other'), server(3, launcher.root, ':app'), server(4, launcher.root, ':library', 'release'),
  ]);
  const restart = vi.spyOn(launcher, 'restart').mockResolvedValue(undefined);
  const wait = vi.spyOn(launcher, 'awaitExit').mockResolvedValue(true);
  const out = join(home, 'ho;me|x=a/dump.json');
  const app = dumpPath(projects, repo, ':app', 'demoDebug');
  const [result, code] = await launcher.run('warmup', { file: file + '/', variant: 'debug', resourcesFrom: 'app', out }, '');
  expect(code).toBe(0);
  expect(result).toMatchObject({ classpath: out, resourcesClasspath: app, stoppedServers: [1], otherServers: [2],
    note: expect.stringContaining('another checkout'), gradle: { calls: 3 } });
  expect(restart).toHaveBeenCalledExactlyOnceWith('1', repoKey(repo));
  expect(wait).toHaveBeenCalledExactlyOnceWith('1');
  for (const path of [out, app]) {
    expect(objectOf(read(path))).toMatchObject({ repo, buildFiles: { 'settings.gradle.kts': expect.any(String) } });
  }
});

it('asks before building unknown variants, and offers included modules if a dump has no resource APK', async () => {
  const launcher = simulatedBuild();
  const runs = join(projects, repoKey(repo), 'warmup-runs.jsonl');
  const variant = write(join(repo, 'library/build/intermediates/classes/release/output'));
  expect(await launcher.run('warmup', { file }, '')).toMatchObject([{ need: 'choose', choose: ['variant'] }, 2]);
  expect(read(runs)).toBe('');
  rmSync(dirname(variant), { recursive: true });
  expect(await launcher.run('warmup', { file }, '')).toMatchObject([{
    options: [':app'], ask: say('choose-app'), nextCall: call('warmup', { file, project: repo }, 'resourcesFrom', [':app']),
  }, 2]);
  const [response] = await launcher.run('warmup', { file, resourcesFrom: ':app' }, '');
  expect(response).toMatchObject({ ok: true, gradle: { calls: 2 } });
  expect(response).not.toHaveProperty('stoppedServers');
  expect(response).not.toHaveProperty('otherServers');
  apk('app');
  expect(await launcher.run('warmup', { file }, '')).toMatchObject([{ ok: true, gradle: { calls: 2 } }, 0]);
});

it('records phase durations and task counts, trims old runs and changes JDK only for Java failures', async () => {
  const launcher = simulatedBuild('jdk');
  const fallback = install('fallback', '17');
  const args = { file, variant: 'debug' };
  const runs = write(join(projects, repoKey(repo), 'warmup-runs.jsonl'), '{}\n'.repeat(1000));
  const records = () => read(runs).trim().split('\n').map(objectOf);
  expect(await launcher.run('warmup', args, '')).toMatchObject([{ ok: false }, 1]);
  expect(records()).toHaveLength(500);
  expect(records().at(-1)).toMatchObject({ jdkFailed: true, buildFiles: buildFingerprint(repo), phases: {}, tasks: {} });
  vi.stubEnv('GRADLE_TEST_MODE', 'own');
  expect(await launcher.run('warmup', args, '')).toMatchObject([{ ok: true, gradleJdk: fallback }, 0]);
  expect(records().at(-1)).toMatchObject({
    ok: true, phases: { settings: 5, configure: 4, graph: 3, execute: 2 },
    tasks: { graphTasks: 12, fromCache: 7, ran: 5 }, targets: [':library/debug'],
  });
  vi.stubEnv('GRADLE_TEST_MODE', 'retry');
  expect(await launcher.run('warmup', args, '')).toMatchObject([{ error: expect.stringContaining('variant candidates') }, 1]);
  expect(records().at(-1)).not.toHaveProperty('jdkFailed');
  vi.stubEnv('GRADLE_TEST_MODE', 'empty');
  expect(await launcher.run('warmup', args, '')).toMatchObject([{ error: expect.stringContaining('empty') }, 1]);
});

it('retries an assumed variant once, while a library with its own resources needs no provider dump', async () => {
  const launcher = simulatedBuild('retry');
  expect(await launcher.run('warmup', { file, resourcesFrom: ':app' }, '')).toMatchObject([
    { ok: true, variant: 'demoDebug', gradle: { calls: 3 } }, 0,
  ]);
  vi.stubEnv('GRADLE_TEST_MODE', 'own');
  apk('library');
  write(join(repo, 'app/build/intermediates/classes/debug/output'));
  expect(await launcher.run('warmup', { file, variant: 'debug', resourcesFrom: 'app' }, '')).toMatchObject([
    { ok: true, resourceApk: true, gradle: { calls: 1 } }, 0,
  ]);
});

it('recognizes the innermost Gradle failure and refuses an unrelated KMP host', () => {
  const prefix = '* What went wrong:\n> outer\n> ';
  const why = prefix + ':library is a KMP module — it is drawn from the dump of the Android app module';
  expect(dumpFailure(prefix + 'inner\n* Try:\n> help', ':app', 'debug', false).response.error).toMatch(/inner$/);
  expect(dumpFailure('help', ':app', 'debug', false).response.error).toContain('check the module name');
  expect(dumpFailure(why, ':library', 'androidMain', false).host).toBeUndefined();
  write(join(repo, 'app/build/intermediates/classes/devDebug/output'));
  expect(dumpFailure(why, ':library', 'androidMain', false, 'app', file, repo).host).toEqual([':app', 'devDebug']);
  const named = why + ' — apps that include it: :app [debug] :watch [debug]';
  expect(dumpFailure(named, ':library', 'androidMain', false, 'other').response).toMatchObject({
    ask: say('choose-app'), options: [':app', ':watch'], error: expect.stringContaining("doesn't include"),
  });
});

it('tries a KMP dump before trusting a host, then uses known app outputs without probing again', async () => {
  const launcher = simulatedBuild(':app [debug]');
  const library = write(join(repo, 'library/build/intermediates/classes/androidMain/output'));
  write(join(repo, 'app/build/intermediates/classes/debug/output'));
  apk('app');
  const run = () => launcher.run('warmup', { file }, '');
  expect(await run()).toMatchObject([{ module: ':app', variant: 'debug', gradle: { calls: 2 } }, 0]);
  vi.stubEnv('GRADLE_TEST_MODE', ':app [debug] :watch [debug]');
  expect(await run()).toMatchObject([{ need: 'choose', options: [':app', ':watch'] }, 2]);
  vi.stubEnv('GRADLE_TEST_MODE', '');
  expect(await run()).toMatchObject([{ error: expect.stringContaining('KMP module') }, 1]);
  saveDump(':app', 'debug', { classPath: [library] });
  expect(await run()).toMatchObject([{ module: ':app', gradle: { calls: 1 } }, 0]);
});

it('only replaces a dump and restarts its server when this Gradle call writes a complete dump', async () => {
  const launcher = simulatedBuild('missing');
  vi.mocked(launcher.seats.anyRepoServers).mockResolvedValue([
    '1\t' + JSON.stringify({ root: launcher.root, module: ':library', variant: 'debug' }),
  ]);
  const restart = vi.spyOn(launcher, 'restart').mockResolvedValue(undefined);
  const wait = vi.spyOn(launcher, 'awaitExit').mockResolvedValue(true);
  const run = () => launcher.run('warmup', { file, variant: 'debug' }, '');
  const path = dumpPath(projects, repo, ':library', 'debug');
  expect(await run()).toMatchObject([{ ok: false }, 1]);
  expect(existsSync(path)).toBe(false);
  write(path);
  expect(await run()).toMatchObject([{ ok: false }, 1]);
  expect(existsSync(path)).toBe(true);
  expect(read(path)).toBe('');
  saveDump(':library', 'debug', { classPath: ['old.jar'], resourceApkPath: 'old.apk', buildFiles: {} });
  const previous = read(path);
  for (const mode of ['missing', 'empty', 'obsolete', 'incomplete', 'no-compile']) {
    vi.stubEnv('GRADLE_TEST_MODE', mode);
    expect(await run()).toMatchObject([{ ok: false }, 1]);
    expect(read(path)).toBe(previous);
  }
  expect(restart).not.toHaveBeenCalled();
  expect(wait).not.toHaveBeenCalled();
  vi.stubEnv('GRADLE_TEST_MODE', 'own');
  expect(await run()).toMatchObject([{ ok: true, classpath: path, stoppedServers: [1] }, 0]);
  expect(objectOf(read(path))).toMatchObject({ classPath: [], resourceApkPath: '/app.apk', repo });
  expect(restart).toHaveBeenCalledExactlyOnceWith('1', repoKey(repo));
  expect(wait).toHaveBeenCalledExactlyOnceWith('1');
});

it.each(['missing-app', 'no-apk'])('preserves both dumps when the provider is unusable (%s)', async mode => {
  const launcher = simulatedBuild(mode);
  write(join(repo, 'app/build/intermediates/javac/devDebug/output'));
  const library = saveDump(':library', 'debug', { classPath: ['old.jar'] });
  const app = saveDump(':app', 'devDebug', { classPath: [], resourceApkPath: 'old.apk' });
  const previous = [read(library), read(app)];
  expect(await launcher.run('warmup', { file, variant: 'debug', resourcesFrom: ':app' }, '')).toMatchObject([
    { ok: false, error: expect.stringMatching(/:app|resource APK/) }, 1,
  ]);
  expect([read(library), read(app)]).toEqual(previous);
  expect(launcher.seats.anyRepoServers).not.toHaveBeenCalled();
});

it('restores the previous provider if the primary output cannot be replaced', async () => {
  const launcher = simulatedBuild();
  const out = join(home, 'directory');
  mkdirSync(out);
  write(join(repo, 'app/build/intermediates/javac/devDebug/output'));
  const app = saveDump(':app', 'devDebug', { classPath: [], resourceApkPath: 'old.apk' });
  const previous = read(app);
  expect(await launcher.run('warmup', { file, out, variant: 'debug', resourcesFrom: ':app' }, '')).toMatchObject([
    { ok: false, error: expect.stringContaining('Could not prepare') }, 1,
  ]);
  expect(read(app)).toBe(previous);
  expect(launcher.seats.anyRepoServers).not.toHaveBeenCalled();
});

it('fingerprints a relocated module from the new dump before publishing it', async () => {
  const launcher = simulatedBuild('relocated');
  const build = write(join(repo, 'custom/build.gradle.kts'), 'plugins {}');
  utimesSync(build, 1, 1);
  const out = join(home, 'external.json');
  const [, code] = await launcher.run('warmup', { project: repo, module: ':app', variant: 'debug', out }, '');
  expect(code).toBe(0);
  expect(dumpWhy(out)).toBe('');
  write(build, 'plugins { java }');
  expect(dumpWhy(out)).toContain('custom/build.gradle.kts');
});

it('finds the first resource APK and variant through the unpublished primary layout', async () => {
  const launcher = simulatedBuild('relocated');
  apk('custom', 'demoDebug');
  write(join(repo, 'custom/build/intermediates/javac/demoDebug/output'));
  expect(await launcher.run('warmup', { file, variant: 'debug' }, '')).toMatchObject([
    { ok: true, resourcesClasspath: dumpPath(projects, repo, ':app', 'demoDebug') }, 0,
  ]);
});

it('keeps the published pair usable if the provider preference cannot be saved', async () => {
  const launcher = simulatedBuild();
  const out = join(home, 'external.json');
  mkdirSync(join(home, 'resources-from.json'));
  expect(await launcher.run('warmup', { file, out, variant: 'debug', resourcesFrom: ':app' }, '')).toMatchObject([
    { ok: true, classpath: out, resourcesClasspath: dumpPath(projects, repo, ':app', 'debug') }, 0,
  ]);
});

it('excludes overlapping foreground and background warmups until the first finishes', async () => {
  const launcher = simulatedBuild('own');
  const args = { file, variant: 'debug' };
  const first = launcher.run('warmup', args, '');
  for (const background of [false, true]) {
    expect(await launcher.run('warmup', { ...args, background }, '')).toMatchObject([{ outcome: 'Preparing' }, 1]);
  }
  expect(await first).toMatchObject([{ ok: true }, 0]);
  expect(existsSync(launcher.preparing(repoKey(repo)))).toBe(false);
});

it('uses absolute daemon build times across zones and ignores unrelated, malformed or post-compile entries', () => {
  const java17 = install('old', '17'), java21 = install('recent', '21');
  const ps = write(join(home, 'bin/ps'), '#!/bin/sh\necho " 101 Mon Sep 28 15:08:12 2026 org.gradle.launcher.daemon.bootstrap.GradleDaemon 9.7.0"');
  vi.stubEnv('PATH', dirname(ps) + ':' + process.env.PATH);
  vi.stubEnv('JAVA_HOME', java17);
  write(join(repo, 'gradle/wrapper/gradle-wrapper.properties'), 'distributionUrl=gradle-9.7.0-all.zip');
  const dir = join(home, '.gradle/daemon/9.7.0');
  const daemon = (pid: number, java: string, start: string, timestamp: string, project = repo) => {
    write(join(dir, 'daemon-' + pid + '.out.log'), start + ' DefaultDaemonContext[javaHome=' + java + ']\n' +
      timestamp + ' Received command: Build{id=1, currentDir=' + project + '}');
  };
  const start = '2025-02-01T00:00:00Z';
  daemon(101, java21, start, '2025-02-01T01:00:00.000+0000', join(repo, 'library'));
  daemon(102, java17, start, '2025-02-01T09:59:59.000+0900');
  daemon(103, java17, start, ' 2025-02-01T01:10:00Z');
  daemon(104, java17, start, '2025-02-01T01:20:00Z', repo + '-other');
  daemon(105, java17, '2025-02-01T04:00:00Z', '2025-02-01T03:00:00Z');
  const selected = () => gradleJdk(repo, repo, projects);
  expect(selected()).toContain('pid 105, stopped');
  compile('', 'DebugKotlin', Date.parse('2025-02-01T02:00:00Z') / 1000);
  expect(selected()).toContain('pid 101)');
  write(ps, '#!/bin/sh\necho "101 org.gradle.launcher.daemon.bootstrap.GradleDaemon 8.14"');
  expect(selected()).toContain('pid 101, stopped');
  write(join(projects, repoKey(repo), 'warmup-runs.jsonl'),
    JSON.stringify({ gradleJdk: java21, jdkFailed: true, buildFiles: buildFingerprint(repo) }));
  expect(selected()).toContain('pid 102, stopped');
});

it('keeps the runtime questions connected and avoids stale prompts during a retry', () => {
  const source = read(join(import.meta.dirname, 'plan.ts'));
  for (const path of globSync(join(import.meta.dirname, '../../mcp/help/ask/*.txt'))) {
    const key = path.split('/').at(-1)!.slice(0, -4);
    expect(source).toContain("'" + key + "'");
    expect(say(key)).not.toBe('');
  }
  expect(runtimeMissing('/java', '', '', 'none').tell).toContain('brew install openjdk@25');
  const input = { module: ':library', toolchain: true, need: 'choose', choose: ['module'], modules: [':app'] };
  const inspect = (command: string, hosted = false, toolchain = true) => doctor(
    { ...input, toolchain }, 2, hosted, '', file, ':library', false, '', {}, [], [], '', '', '', '',
    [{ command }], [{ command: 'warmup', nextCall: call('warmup', { file }, 'module', [':app']) }],
  )[0];
  const waiting = inspect('warmup');
  expect(waiting).toMatchObject({ missing: ['preparing', 'server'], nextCall: call('show', { target: file }) });
  for (const key of ['lastRun', 'choose', 'ask', 'need']) expect(waiting).not.toHaveProperty(key);
  expect(inspect('warmup', true)).toMatchObject({ ok: true, missing: [] });
  expect(inspect('setup', false, false)).toMatchObject({ missing: ['preparing', 'dump', 'server'], ask: expect.stringContaining(say('dump')) });
});
