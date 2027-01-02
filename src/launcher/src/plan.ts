import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { call, type Data, objectOf, read, repoKey, say } from './common.ts';
import { javaBinary, pathKey, windows } from './host.ts';
import {
  dumpHosts, dumpPath, dumpWhy, files, jarProblem, moduleDir, moduleDump, pick, pickFresh, pickProvider, resourceApks, resourceVariant,
  settingsModules, variantsObserved,
} from './project.ts';

export function localTime(ms: number) {
  const date = new Date(ms);
  return new Date(ms - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
}

function dependencyIssue(primary: string, variant: string, module: string) {
  if (!module || !variant) return;
  const path = moduleDump(dirname(primary), module, variant);
  if (!existsSync(path)) return;
  const why = jarProblem(objectOf(read(path)));
  if (why) return { dumpOutdated: path, why };
}

export function requiredDumpIssue(paths: string[], module: string, file: string, running: boolean) {
  if (!paths.length) return;
  const dumps = paths.map(path => objectOf(read(path)));
  const [home, app] = dumps;
  const { project, variant } = home;
  const repo = home.repo || home.repoRoot;
  for (const [index, data] of dumps.entries()) {
    const why = running ? jarProblem(data) : dumpWhy(paths[index]);
    if (why) return {
      dumpOutdated: paths[index], why,
      nextCall: call('warmup', { file, project: repo, module: project, variant, resourcesFrom: app?.project }),
    };
  }
  if (module === project || module === app?.project) return;
  const issue = dependencyIssue(paths[0], variant, module);
  if (issue) return {
    ...issue, nextCall: call('warmup', { file, project: repo, module, variant, resourcesFrom: app?.project || project }),
  };
}

export function plan(repo: string, module: string, file: string, toolchain: boolean,
  gradleJdk: string, projects: string): [Data, number] {
  const moddir = moduleDir(repo, module);
  let variants = variantsObserved(repo, module), observedFrom = '';
  if (!variants.length) {
    for (const name of settingsModules(repo)) {
      variants = variantsObserved(repo, name);
      if (variants.length) {
        observedFrom = name;
        break;
      }
    }
  }
  const rows = resourceApks(repo);
  const folder = join(projects, repoKey(repo));
  const prefix = module.replace(/^:+/, '').replaceAll(':', '_') + '-';
  const records: string[] = [], known: string[] = [];
  let hint;
  for (const name of files(folder)) {
    if (!name.endsWith('.json')) continue;
    if (name.startsWith(prefix)) records.push(name.slice(prefix.length, -5));
    const dump = objectOf(read(join(folder, name)));
    if (Array.isArray(dump.variantsKnown)) known.push(...dump.variantsKnown);
    if (dump.defaultHint && Object.keys(dump.defaultHint).length) hint ||= dump.defaultHint;
  }

  const fresh = pickFresh(moddir, variants);
  const choices = variants.length ? variants : known;
  const [chosen, by] = fresh.variant ? [fresh.variant, 'fresh'] : choices.length ? pick(choices, hint) : ['debug', 'assumed'];
  const dump = chosen && dumpPath(projects, repo, module, chosen);
  const [java, source = ''] = gradleJdk.split('\t');
  let why = dump && existsSync(dump) ? dumpWhy(dump) : '';
  const out: Data = {
    ok: false, repo, module, toolchain, variant: chosen || null, variantChosenBy: by || null, variantsObserved: variants,
    classpath: dump && existsSync(dump) && !why ? dump : null, gradleJdk: java || null, gradleJdkFrom: source,
  };
  if (fresh.variant && fresh.time) out.variantBuiltAt = localTime(fresh.time);
  const others = records.filter(record => record !== chosen);
  if (chosen && others.length && !out.classpath) out.variantChanged = { from: others };
  if (!variants.length && known.length) out.variantsKnown = [...new Set(known)].sort();
  if (why) out.dumpOutdated = dump;
  if (observedFrom) out.variantsObservedFrom = observedFrom;
  if (rows.length) {
    out.resourceApks = rows;
    out.moduleHasResourceApk = rows.some(row => row.module === module && (!chosen || row.variant === chosen));
  }

  let provider = '';
  let options: string[] = [];
  const choose: string[] = chosen ? [] : ['variant'];
  if (chosen && rows.length && !out.moduleHasResourceApk) {
    const [app, reason, left] = pickProvider(rows, module, folder);
    if (app) {
      const appVariant = resourceVariant(repo, app, chosen);
      const appDump = dumpPath(projects, repo, app, appVariant);
      const appWhy = dumpWhy(appDump);
      const usable = !appWhy;
      if (!out.classpath && usable && dumpHosts(appDump, repo, module)) {
        const issue = dependencyIssue(appDump, appVariant, module);
        if (issue) return [{
          ...out, ...issue, need: 'setup', resourcesFrom: app, resourcesClasspath: appDump,
          nextCall: call('warmup', { file, project: repo, module, variant: appVariant, resourcesFrom: app }),
        }, 1];
        Object.assign(out, { classpath: appDump, host: app, hostChosenBy: reason });
        delete out.variantChanged;
        delete out.dumpOutdated;
        why = '';
      } else {
        provider = app;
        if (!why && appWhy && existsSync(appDump)) {
          why = appWhy;
          out.dumpOutdated = appDump;
        }
        Object.assign(out, { resourcesFrom: app, resourcesFromBy: reason, resourcesClasspath: usable ? appDump : null });
      }
    } else {
      choose.push('resourcesFrom');
      options = left;
    }
  }

  const warmup = { file, module: file ? undefined : module, resourcesFrom: provider, project: repo };
  if (choose.length) {
    out.need = 'choose';
    out.choose = choose;
    out.hint = 'variant means no debug variant was observed — give one as variant. ' +
      'resourcesFrom: give the one module in resourceApks with the resources and theme to draw this screen as resourcesFrom';
    out.nextCall = choose.includes('resourcesFrom') ? call('warmup', warmup, 'resourcesFrom', options) :
      variants.length ? call('warmup', warmup, 'variant', variants.slice(0, 8)) : call('warmup', warmup);
    return [out, 2];
  }
  if (out.classpath && toolchain && (!provider || out.resourcesClasspath)) {
    out.ok = true;
    out.nextCall = call('start', { classpath: out.classpath, resourcesFrom: out.resourcesClasspath, show: file });
    return [out, 0];
  }
  out.need = 'setup';
  if (why) out.why = "the dump can't be used — " + why;
  out.nextCall = call('warmup', warmup);
  return [out, 1];
}

const questions: Record<string, string> = {
  module: 'choose-module', resourcesFrom: 'choose-app', variant: 'choose-variant',
};

function chooseOptions(out: Data): [string, string[]] {
  for (const slot of [out.nextCall, out.thenCall]) {
    if (questions[slot?.choose]) return [questions[slot.choose], slot.options || []];
  }
  const choose = out.choose || [];
  if (choose.includes('module')) return ['choose-module', out.modules || []];
  if (choose.includes('resourcesFrom')) {
    return ['choose-app', [...new Set<string>((out.resourceApks || []).map((row: Data) => row.module))].sort()];
  }
  if (choose.includes('variant')) return ['choose-variant', out.variantsObserved || []];
  return ['', []];
}

function runtimeTell(out: Data) {
  const parts = [];
  if (out.jdk) {
    parts.push(out.jdkVersion ? say('jdk-old', { jdk: out.jdk, version: out.jdkVersion }) :
      out.jdkSearched ? say('jdk-searched') : say('jdk-none', { jdk: out.jdk }), say('jdk'));
  }
  if (out.sdk) parts.push(say('sdk', { sdk: out.sdk }));
  return [...parts, say('again')].join(' ');
}

export function runtimeMissing(jdk: string, found = '', sdk = '', jdkFrom = ''): Data {
  const out: Data = { ok: false, missing: [] };
  const errors: string[] = [];
  if (jdk) {
    out.missing.push('jdk');
    out.jdk = jdk;
    if (found) {
      out.jdkVersion = found;
      errors.push('Java ' + found + ' at ' + jdk + ' — the server needs 21 or later');
    } else if (jdkFrom === 'none') {
      out.jdkSearched = true;
      const places = windows ? 'Android Studio and JAVA_HOME' : 'Android Studio, JAVA_HOME, JavaVirtualMachines, Homebrew and SDKMAN';
      errors.push('No Java 21 or later found (PREVUE_JDK unset; looked at ' + places + ')');
    } else {
      errors.push(windows ? 'No usable JDK at ' + jdk + ' (expected bin\\' + javaBinary + ' and lib\\jvm.cfg)' : 'No java at ' + jdk + '/bin/java');
    }
  }
  if (sdk) {
    out.missing.push('sdk');
    out.sdk = sdk;
    errors.push('No Android SDK platform at ' + sdk + '/platforms/*/android.jar');
  }
  return { ...out, error: errors.join('; '), tell: runtimeTell(out) };
}

export function withAsk(out: Data, missing: string[] = [], home = '') {
  if (out.sandbox) {
    if (!out.sandbox.restartNeeded) {
      const path = join(home, '.prevue');
      const root = JSON.stringify(windows ? path.replaceAll('\\', '/') : path).slice(1, -1);
      out.ask = say('sandbox', { config: out.sandbox.config, root });
    }
    out.tell = say('sandbox-restart');
  } else if (missing.includes('network')) {
    out.tell = say('network');
  } else if (missing.includes('jdk') || missing.includes('sdk')) {
    out.tell = runtimeTell(out);
  } else {
    const [question, choices] = chooseOptions(out);
    const options = choices.filter(Boolean);
    const parts = question && options.length ? [say(question)] : [];
    const resourcesOnly = missing.length === 1 && missing[0] === 'dump' && out.serverStale?.length === 1 &&
      out.serverStale[0] === 'resources' && out.classpath && (!out.resourcesFrom || out.resourcesClasspath) &&
      !out.variantChanged && !out.dumpOutdated && !out.lastRun;
    if (!parts.length && resourcesOnly) return out;
    if (missing.includes('toolchain')) {
      parts.push(say(missing.includes('dump') ? 'toolchain-dump' : 'toolchain'));
    } else if (missing.includes('dump')) {
      const changed = out.variantChanged || out.dumpOutdated || out.serverStale?.length;
      const resources = !out.dumpOutdated && out.serverStale?.includes('resources');
      parts.push(say(resources ? 'dump-resources' : changed ? 'dump-changed' : 'dump'));
    }
    if (parts.length) {
      if (options.length) out.options = options;
      else parts.push(say('proceed'));
      out.ask = parts.join(' ');
    }
  }
  return out;
}

function writablePrevueRoot(body: string, home: string) {
  const array = /^\s*writable_roots\s*=\s*\[([\s\S]*)/m.exec(body)?.[1];
  if (!array) return false;
  const root = pathKey(join(home, '.prevue'));
  for (const [token] of array.matchAll(/#[^\r\n]*|"(?:\\.|[^"\\\r\n])*"|'[^'\r\n]*'|\]/g)) {
    if (token === ']') break;
    if (token.startsWith('#')) continue;
    let path: string;
    try {
      path = token.startsWith("'") ? token.slice(1, -1) : JSON.parse(token);
    } catch {
      continue;
    }
    const key = pathKey(path).replace(/\/+$/, '');
    if (key === root || key === '~/.prevue') return true;
  }
  return false;
}

function codexSandbox(env: NodeJS.ProcessEnv, dataHome: string) {
  if (env.CODEX_SANDBOX_NETWORK_DISABLED !== '1') return;
  const home = env.HOME || homedir();
  const config = join(env.CODEX_HOME || join(home, '.codex'), 'config.toml');
  const text = read(config);
  const section = /^\[sandbox_workspace_write\][ \t]*$([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(text)?.[1] || '';
  const body = [section, ...[...text.matchAll(/^sandbox_workspace_write\.(.*)$/gm)].map(match => match[1])].join('\n');
  const configured = /^\s*network_access\s*=\s*true\b/m.test(body) && writablePrevueRoot(body, dataHome);
  return { agent: 'codex', networkDisabled: true, configured, config, ...(configured ? { restartNeeded: true } : {}) };
}

export function doctor(input: Data, rc: number, alive: boolean, viewer: string, file: string, dmod: string,
  blocked: boolean, blockedMsg: string, env: NodeJS.ProcessEnv, modules: string[] = [], stale: string[] = [],
  noJdk = '', jdkVer = '', noSdk = '', jdkFrom = '', preparing: Data[] = [], lastRuns: Data[] = [],
  activeDumps: string[] = []): [Data, number] {
  const out = { ...input };
  const hosted = alive && out.module && (modules.length ? modules : [dmod]).includes(out.module);
  if (hosted) {
    rc = 0;
    for (const key of ['need', 'choose', 'hint', 'why', 'dumpOutdated', 'variantChanged']) delete out[key];
    Object.assign(out, requiredDumpIssue(activeDumps, out.module, file, true));
  } else if (alive && dmod && out.module && dmod !== out.module) alive = false;
  let missing: string[] = [];
  const dataHome = (windows ? env.USERPROFILE : env.HOME) || homedir();
  const sandbox = codexSandbox(env, dataHome);
  if (sandbox) {
    out.sandbox = sandbox;
    missing.push('sandbox');
  }
  if ((noJdk || noSdk) && !alive && !blocked && !('error' in out)) {
    const { missing: needs, ok, error, tell, ...details } = runtimeMissing(noJdk, jdkVer, noSdk, jdkFrom);
    missing.push(...needs);
    Object.assign(out, details);
  }
  const runtime = missing.includes('jdk') || missing.includes('sdk');
  if (out.toolchain === false) missing.push('toolchain');
  if (hosted ? out.dumpOutdated : !('error' in out) && (rc === 2 || !out.classpath || (out.resourcesFrom && !out.resourcesClasspath))) {
    missing.push('dump');
  }
  if (!alive || blocked) stale = [];
  if (stale.length) {
    out.serverStale = stale;
    if (!missing.includes('dump')) missing.push('dump');
  }
  const running = new Set(preparing.map(item => item.command));
  const held = missing.filter(item => (item === 'toolchain' && running.has('setup')) || (item === 'dump' && running.has('warmup')));
  if (held.length || (running.has('warmup') && !hosted)) {
    const at = held.length ? missing.indexOf(held[0]) : missing.length;
    missing = missing.filter(item => !held.includes(item));
    missing.splice(at, 0, 'preparing');
    out.preparing = preparing;
  }
  if (held.includes('dump')) {
    for (const key of ['need', 'choose', 'hint']) delete out[key];
    if (rc === 2) rc = 1;
  }
  const finished = lastRuns.filter(run => !running.has(run.command));
  if (!hosted && !missing.includes('dump') && !('error' in out) &&
      finished.some(run => run.command === 'warmup' && run.nextCall?.choose)) missing.push('dump');
  const last = finished.find(run => missing.includes(run.command === 'setup' ? 'toolchain' : 'dump'));
  if (last) out.lastRun = last;
  if (blocked) {
    missing.push('network');
    out.networkBlocked = true;
    out.error = blockedMsg;
  } else if (!alive) missing.push('server');
  out.server = alive;
  if (viewer) out.viewer = viewer;
  out.missing = missing;
  if (runtime) {
    delete out.choose;
    if (rc === 2) rc = 1;
  }
  if (rc !== 2) delete out.need;
  const next = out.nextCall;
  delete out.nextCall;
  delete out.thenCall;
  if (!blocked) {
    let dump = !stale.length || next?.tool === 'warmup' ? next : call('warmup', { file, resourcesFrom: out.resourcesFrom });
    if (last?.nextCall?.tool === 'warmup' && last.nextCall.choose) dump = last.nextCall;
    if (runtime) out.nextCall = call('doctor', { file });
    else if (missing.includes('toolchain')) {
      out.nextCall = call('setup');
      if (missing.includes('dump') && dump) out.thenCall = dump;
      else if (file) out.thenCall = call('show', { target: file });
    } else if (missing.includes('dump')) {
      if (dump) out.nextCall = dump;
    } else if (missing.includes('preparing') || !missing.includes('server') || next) {
      out.nextCall = call('show', { target: file });
    }
  }
  withAsk(out, missing, dataHome);
  out.ok = !missing.length && !('error' in out);
  return [out, rc === 2 || ('error' in out && !blocked) ? 2 : missing.length ? 1 : 0];
}
