import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, globSync, openSync, readSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { binary, objectOf, read, repoKey } from './common.ts';
import { javaBinary, pathKey, windows } from './host.ts';

const studio = 'Applications/Android Studio.app/Contents/jbr/Contents/Home';
type Installation = { home: string; numbers: number[] };

function numbers(home: string) {
  const release = /^JAVA_VERSION="([^"]*)"/m.exec(read(join(home, 'release')))?.[1];
  const values = (release?.match(/\d+/g) ?? []).map(Number);
  return values[0] === 1 && values.length > 1 ? values.slice(1) : values;
}

export function version(home: string): number | undefined {
  return numbers(home)[0];
}

export function hasJava(home: string) {
  return !!home && binary(join(home, 'bin', javaBinary)) &&
    (!windows || !!statSync(join(home, 'lib/jvm.cfg'), { throwIfNoEntry: false })?.isFile());
}

function searchPlaces() {
  const { PREVUE_JDK_SEARCH, JAVA_HOME, HOMEBREW_PREFIX, SDKMAN_DIR } = process.env;
  if (PREVUE_JDK_SEARCH) return { prefer: [], patterns: PREVUE_JDK_SEARCH.split(delimiter).filter(Boolean) };
  if (windows) return {
    prefer: [join(process.env.ProgramFiles || 'C:\\Program Files', 'Android/Android Studio/jbr')],
    patterns: JAVA_HOME ? [JAVA_HOME] : [],
  };
  const brews = HOMEBREW_PREFIX ? [HOMEBREW_PREFIX] : ['/opt/homebrew', '/usr/local'];
  return {
    prefer: ['/' + studio, join(homedir(), studio)],
    patterns: [
      ...(JAVA_HOME ? [JAVA_HOME] : []),
      join(homedir(), 'Library/Java/JavaVirtualMachines/*/Contents/Home'),
      '/Library/Java/JavaVirtualMachines/*/Contents/Home',
      ...brews.map(prefix => join(prefix, 'opt/openjdk*/libexec/openjdk.jdk/Contents/Home')),
      join(SDKMAN_DIR || join(homedir(), '.sdkman'), 'candidates/java/*'),
    ],
  };
}

function canonical(home: string) {
  try { return pathKey(realpathSync(home)); } catch { return pathKey(resolve(home)); }
}

function installed({ prefer, patterns }: ReturnType<typeof searchPlaces>) {
  const seen = new Set<string>();
  const homes: Installation[] = [];
  const matches = patterns.flatMap(pattern => windows && !/[*?]/.test(pattern) ? [pattern] :
    globSync(windows ? pattern.replaceAll('\\', '/') : pattern).sort());
  for (const home of [...prefer, ...matches]) {
    if (!hasJava(home)) continue;
    const key = canonical(home);
    if (seen.has(key)) continue;
    seen.add(key);
    const values = numbers(home);
    if (values.length) homes.push({ home, numbers: values });
  }
  return homes;
}

function rank(a: Installation, b: Installation) {
  const group = (major: number) => major === 25 ? 0 : major < 25 ? 1 : 2;
  const left = a.numbers[0], right = b.numbers[0];
  if (left !== right) return group(left) - group(right) || Math.abs(left - 25) - Math.abs(right - 25);
  for (let i = 1; i <= 4; i++) {
    const diff = (b.numbers[i] || 0) - (a.numbers[i] || 0);
    if (diff) return diff;
  }
  return 0;
}

export function jdk(): [string, string] {
  if (process.env.PREVUE_JDK) return [process.env.PREVUE_JDK, 'PREVUE_JDK'];
  const places = searchPlaces();
  for (const home of places.prefer) {
    if (hasJava(home) && (version(home) ?? 21) >= 21) return [home, 'ok'];
  }
  const candidates = installed(places).sort(rank);
  const supported = candidates.find(jdk => jdk.numbers[0] >= 21);
  if (supported) return [supported.home, 'ok'];
  if (candidates.length) return [candidates[0].home, 'old'];
  const missing = places.prefer[0] || places.patterns[0];
  return missing ? [missing, 'none'] : ['/' + studio, 'error'];
}

export const rootBuildFiles = ['build.gradle.kts', 'build.gradle', 'settings.gradle.kts', 'settings.gradle',
  'gradle.properties', 'gradle/libs.versions.toml'];

export function buildFingerprint(repo: string) {
  const hash = createHash('sha1');
  for (const name of rootBuildFiles) {
    let data: Buffer;
    try { data = readFileSync(join(repo, name)); } catch { data = Buffer.from('-'); }
    hash.update(name + '\0').update(createHash('sha1').update(data).digest());
  }
  return hash.digest('hex');
}

export function jdkError(output: string) {
  return /Inconsistent JVM[- ]Target Compatibility|Unsupported class file major version|compiled by a more recent version of the Java Runtime|requires at least JVM runtime version|Unknown Kotlin JVM target|Gradle requires JVM \d+ or later|Android Gradle plugin requires Java/i.test(output);
}

function major(home: string) {
  return version(home) ?? canonical(home);
}

function failedMajors(repo: string, folder: string) {
  const records = read(join(folder, 'warmup-runs.jsonl')).split('\n').map(line => objectOf(line));
  const failed = new Set<string | number>();
  if (!records.some(item => item.jdkFailed)) return failed;
  const fingerprint = buildFingerprint(repo);
  for (const record of records) {
    if (typeof record.gradleJdk !== 'string') continue;
    if (record.ok) failed.delete(major(record.gradleJdk));
    else if (record.jdkFailed && record.buildFiles === fingerprint) failed.add(major(record.gradleJdk));
  }
  return failed;
}

function guess(repo: string): [string, string] {
  const home = process.env.JAVA_HOME || '';
  const settings: [string, RegExp][] = [
    ['.gradle/config.properties', /^java\.home=(.*)$/m],
    ['.idea/gradle.xml', /<option name="gradleJvm" value="([^"]*)"/],
    ['gradle.properties', /^org\.gradle\.java\.home=(.*)$/m],
  ];
  for (const [filename, pattern] of settings) {
    const value = pattern.exec(read(join(repo, filename)))?.[1];
    if (!value) continue;
    const linked = filename === '.idea/gradle.xml' && value === '#JAVA_HOME';
    const path = linked ? home : windows && filename.endsWith('.properties') ? value.replace(/\\([\\:= ])/g, '$1') :
      filename === '.gradle/config.properties' ? value.replace(/\\([:=])/g, '$1') : value;
    if (hasJava(path)) return [path, linked ? filename + ' (#JAVA_HOME)' : filename];
  }
  if (hasJava(home)) return [home, 'JAVA_HOME (guessed — no project record or build log)'];
  const probe = spawnSync(javaBinary, ['-XshowSettings:properties', '-version'], { encoding: 'utf8' });
  const path = /^\s*java\.home = (.*)$/m.exec(probe.stderr || '')?.[1];
  if (path && hasJava(path)) return [path, 'java on PATH (guessed — no project record or build log)'];
  const [server] = jdk();
  return hasJava(server) ? [server, "the server's JDK (guessed — no java in the shell)"] : ['', 'none'];
}

function list(dir: string) {
  try { return readdirSync(dir); } catch { return []; }
}

function startedAfter(path: string, time: number) {
  try {
    const fd = openSync(path, 'r');
    try {
      const header = Buffer.alloc(64);
      readSync(fd, header);
      const stamp = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.\d+)?([+-]\d{4}|Z)?\S*[^\S\n]/.exec(header.toString());
      return !!stamp && Date.parse(stamp[1] + (stamp[2] || '')) > time;
    } finally {
      closeSync(fd);
    }
  } catch {
    return false;
  }
}

function daemonBuild(repo: string, moduleDir: string, gradle: string, failed: Set<string | number>) {
  const kotlin = join(moduleDir, 'build/kotlin');
  const times = list(kotlin).map(name =>
    statSync(join(kotlin, name, 'cacheable/last-build.bin'), { throwIfNoEntry: false })?.mtimeMs ?? 0);
  const before = Math.max(0, ...times) || Infinity;
  const logDir = join(process.env.GRADLE_USER_HOME || join(homedir(), '.gradle'), 'daemon', gradle);
  const logs = list(logDir).filter(name => /^daemon-\d+\.out\.log$/.test(name)).map(name => ({
    path: join(logDir, name),
    pid: name.split(/[.-]/)[1],
    modified: statSync(join(logDir, name), { throwIfNoEntry: false })?.mtimeMs ?? 0,
  })).sort((a, b) => b.modified - a.modified);
  let best: { when: number; pid: string; home: string } | undefined;
  const root = pathKey(repo);
  const prefix = root.replace(/\/$/, '') + '/';
  for (const log of logs) {
    if (best && log.modified < best.when) break;
    if (Number.isFinite(before) && startedAfter(log.path, before)) continue;
    const text = read(log.path);
    if (!windows && !text.includes(repo)) continue;
    const home = /DefaultDaemonContext\[[^\]]*?javaHome=([^,\]]+)/.exec(text)?.[1];
    if (!home || !hasJava(home) || (failed.size && failed.has(major(home)))) continue;
    for (const match of text.matchAll(/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.\d+)?([+-]\d{4}|Z)?\S*[^\S\n].*?Received command: Build\{[^\n]*?currentDir=([^,}\n]+)/gm)) {
      const cwd = pathKey(match[3]);
      if (cwd !== root && !cwd.startsWith(prefix)) continue;
      const when = Date.parse(match[1] + (match[2] || ''));
      if (when <= before && (!best || when > best.when)) best = { home, when, pid: log.pid };
    }
  }
  return best;
}

export function gradleJdk(repo: string, moduleDir: string, projects: string) {
  const folder = join(projects, repoKey(repo));
  const failed = failedMajors(repo, folder);
  const wrapper = read(join(repo, 'gradle/wrapper/gradle-wrapper.properties'));
  const gradle = /gradle-([0-9][0-9.]*)-(?:bin|all)/.exec(wrapper)?.[1];
  const daemon = gradle && daemonBuild(repo, moduleDir, gradle, failed);
  if (daemon) {
    if (windows) return daemon.home + '\tthe Gradle daemon that last built this repository (pid ' + daemon.pid + ')';
    const ps = spawnSync('ps', ['-axo', 'pid=,lstart=,command='], {
      encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' },
    });
    const alive = (ps.stdout || '').split('\n').some(line =>
      line.trim().split(/\s+/, 1)[0] === daemon.pid &&
      /org\.gradle\.launcher\.daemon\.bootstrap\.GradleDaemon\s+(\S+)/.exec(line)?.[1] === gradle);
    return daemon.home + '\tthe Gradle daemon that last built this repository (pid ' + daemon.pid + (alive ? ')' : ', stopped)');
  }
  const last = read(join(folder, 'gradle-jdk')).trim();
  if (hasJava(last) && !failed.has(major(last))) return last + '\tthe JDK Prevue used last time';
  const [home, source] = guess(repo);
  if (failed.size && (!home || failed.has(major(home)))) {
    const alternative = installed(searchPlaces()).filter(j => j.numbers[0] >= 17 && !failed.has(j.numbers[0])).sort(rank)[0];
    if (alternative) return alternative.home + '\ta JDK found on this machine (the JDK picked before failed with a JDK error)';
    if (home) return home + '\t' + source + ' — failed with a JDK error last time, no JDK of another version found';
  }
  return home + '\t' + source;
}
