import { execFile } from 'node:child_process';
import { existsSync, globSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, join, normalize, relative, sep } from 'node:path';
import { promisify } from 'node:util';
import { isMap, merge, parse, strings, type Module, type Properties, type Value } from './bp.mts';
import { AOSP, EMSCRIPTEN, LIB, NATIVE, OUT, OVERLAY, TOOLCHAIN, environment, read, run, sha256 } from './layout.mts';
import * as overrides from './wasm_overrides.mts';

type Entry = Module & { dir: string };
const execute = promisify(execFile);

function index(root: string) {
  const modules = new Map<string, Entry>();
  function visit(dir: string) {
    const entries = readdirSync(dir, { withFileTypes: true });
    const files = ['Android.bp', 'Android.gen.bp'].filter(name => entries.some(entry => entry.name === name));
    if (files[0] === 'Android.bp') {
      for (const file of files) {
        let parsed;
        try {
          parsed = parse(read(join(dir, file)));
        } catch (error) {
          if (!(error instanceof SyntaxError) || file !== 'Android.bp') throw error;
          break;
        }
        for (const { type, props } of parsed) {
          if (typeof props.name !== 'string') continue;
          const old = modules.get(props.name);
          if (!old || (type.startsWith('cc_') && !old.type.startsWith('cc_'))) {
            modules.set(props.name, { type, dir, props });
          }
        }
      }
    }
    for (const name of entries.filter(e => e.isDirectory() && e.name !== '.git').map(e => e.name).sort()) {
      visit(join(dir, name));
    }
  }
  visit(root);
  return modules;
}

function expand(dir: string, pattern: string) {
  return globSync(pattern, { cwd: dir }).sort().map(file => join(dir, file));
}

function flags(value: Value) {
  return strings(value).flatMap(flag => flag.split(/\s+/)).filter(flag => flag && !flag.startsWith('-W'));
}

export function planner(root = AOSP) {
  const modules = index(root);

  function resolved(name: string): Properties {
    const entry = modules.get(name);
    if (!entry) throw new Error(`no such module: ${name}`);
    let props: Properties = {};
    for (const base of strings(entry.props.defaults)) {
      if (!modules.has(base)) continue;
      const defaults = resolved(base);
      delete defaults.name;
      props = merge(props, defaults);
    }
    props = merge(props, entry.props);
    const target = props.target;
    if (isMap(target)) {
      for (const key of ['host', 'not_windows', 'linux', 'host_linux', 'linux_glibc']) {
        const value = target[key];
        if (isMap(value)) props = merge(props, value);
      }
    }
    delete props.target;
    delete props.arch;
    return overrides.adjust(name, props);
  }

  function exported(name: string, seen: Set<string>): string[] {
    const entry = modules.get(name);
    if (!entry || seen.has(name)) return [];
    seen.add(name);
    const props = resolved(name);
    const includes = [...strings(props.export_include_dirs), ...strings(props.export_system_include_dirs)];
    const keys = ['export_static_lib_headers', 'export_shared_lib_headers', 'export_header_lib_headers', 'whole_static_libs'];
    return [
      ...includes.map(path => join(entry.dir, path)),
      ...keys.flatMap(key => strings(props[key]).flatMap(dep => exported(dep, seen))),
    ];
  }

  function sources(name: string, dir: string, props: Properties) {
    const excluded = new Set(strings(props.exclude_srcs).flatMap(pattern => expand(dir, pattern)));
    const paths = strings(props.srcs).flatMap(pattern => {
      if (!pattern.startsWith(':')) return expand(dir, pattern);
      const group = pattern.slice(1).split('{')[0];
      const entry = modules.get(group);
      if (entry?.type !== 'filegroup') {
        console.error(`  ! ${name}: skipping generated source ${pattern}`);
        return [];
      }
      return strings(resolved(group).srcs).flatMap(path => expand(entry.dir, path));
    });
    for (const extra of overrides.extraSources[name] ?? []) paths.push(join(dir, extra));
    return paths.filter(file => /\.(c|cc|cpp|cxx|S)$/.test(file) && !excluded.has(file)
      && !overrides.drop[name]?.some(pattern => pattern.test(relative(dir, file))));
  }

  return function plan(name: string) {
    const props = resolved(name);
    const dir = modules.get(name)!.dir;
    const seen = new Set([name]);
    const inc = new Set([
      ...overrides.prepend[name] ?? [], join(NATIVE, 'compat'),
      ...strings(props.local_include_dirs).map(path => join(dir, path)),
      ...strings(props.export_include_dirs).map(path => join(dir, path)),
      ...strings(props.include_dirs).map(path => join(root, path)),
      ...overrides.dependencies.flatMap(key => strings(props[key]).flatMap(dep => exported(dep, seen))),
      ...overrides.globalIncludes,
    ].map(path => normalize(path).replace(/\/$/, '')));
    const base = ['-O2', '-g0', '-Wno-everything', '-fno-exceptions', '-D__STDC_FORMAT_MACROS', '-D__STDC_CONSTANT_MACROS',
      '-D__STDC_LIMIT_MACROS', '-D_GNU_SOURCE', ...overrides.globalFlags];
    if (!props.rtti) base.push('-fno-rtti');
    const common = [...base, ...flags(props.cflags), ...overrides.extraFlags[name] ?? []];
    return {
      srcs: sources(name, dir, props), inc: [...inc], quote: [dir],
      cpp: [...common, '-std=' + (props.cpp_std || 'gnu++23'), ...flags(props.cppflags)],
      c: [...common, '-std=' + (props.c_std || 'gnu17'), ...flags(props.conlyflags)],
    };
  };
}

export type Plan = ReturnType<ReturnType<typeof planner>>;

export function includeFlags({ quote, inc }: Pick<Plan, 'quote' | 'inc'>) {
  function overlay(dir: string) {
    const patched = join(OVERLAY, relative(AOSP, dir));
    return dir.startsWith(AOSP + sep) && statSync(patched, { throwIfNoEntry: false })?.isDirectory() ? [patched, dir] : [dir];
  }
  return [
    ...quote.flatMap(overlay).map(path => '-iquote' + path),
    ...inc.flatMap(overlay).map(path => '-I' + path),
    ...quote.map(path => '-idirafter' + path),
  ];
}

function headers(dep: string) {
  const text = read(dep).replaceAll('\\\n', ' ');
  const colon = text.indexOf(':');
  if (colon < 0) throw new Error(`Invalid dependency file: ${dep}`);
  return text.slice(colon + 1).trim().split(/\s+/);
}

export function fresh(obj: string, key: string) {
  const built = statSync(obj, { throwIfNoEntry: false });
  if (!built || !existsSync(obj + '.d') || !existsSync(obj + '.key') || read(obj + '.key') !== key) return false;
  return headers(obj + '.d').every(file => {
    const input = statSync(file, { throwIfNoEntry: false });
    return input && input.mtimeMs <= built.mtimeMs;
  });
}

export async function compile(name: string, plan: Plan) {
  const includes = includeFlags(plan);
  const env = environment();
  const toolchain = read(join(TOOLCHAIN, '.sha256'));
  const objects = plan.srcs.map(file => join(OUT, 'obj', name, relative(AOSP, file) + '.o'));
  const errors: string[] = [];
  const pending = plan.srcs.entries();

  async function worker() {
    for (const [index, source] of pending) {
      const obj = objects[index];
      const rel = relative(AOSP, source);
      const patched = join(OVERLAY, rel);
      const replace = existsSync(patched);
      const isC = source.endsWith('.c');
      const compiler = join(EMSCRIPTEN, isC ? 'emcc' : 'em++');
      const args = ['-c', replace ? patched : source, '-o', obj, '-MD', '-MF', obj + '.d',
        ...isC ? plan.c : plan.cpp, ...replace ? ['-iquote' + dirname(source)] : [], ...includes];
      const key = sha256([toolchain, compiler, ...args].join('\0'));
      if (fresh(obj, key)) continue;
      mkdirSync(dirname(obj), { recursive: true });
      rmSync(obj + '.key', { force: true });
      try {
        await execute(compiler, args, { env });
        writeFileSync(obj + '.key', key);
      } catch (error) {
        errors[index] = rel + '\n' + (error instanceof Error && 'stderr' in error ? error.stderr : String(error));
      }
    }
  }
  await Promise.all(Array.from({ length: availableParallelism() }, worker));
  const failed = errors.filter(Boolean);
  if (failed.length) throw new Error(`${name}: ${failed.length} sources failed\n` + failed.slice(0, 8).map(e => e.slice(0, 2000)).join('\n'));
  mkdirSync(LIB, { recursive: true });
  const archive = join(LIB, name + '.a');
  rmSync(archive, { force: true });
  run(join(EMSCRIPTEN, 'emar'), ['rcs', archive, ...objects], undefined, env);
  console.log(`${name}: ${objects.length} sources`);
  return new Set(objects.flatMap(obj => headers(obj + '.d')).map(normalize));
}
