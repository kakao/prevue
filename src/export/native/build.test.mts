import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { bindings, registry } from './bridge/generate.mts';
import { checkUndefined, createCheckout } from './build.mts';
import { aconfig, symbolValues } from './tools/headers/aconfig_from_binary.mts';
import { aidl } from './tools/headers/aidl_stub.mts';
import { inputLabels } from './tools/headers/input_labels.mts';
import { releaseFlags } from './tools/headers/release_flags.mts';
import { sysprop } from './tools/headers/sysprop_stub.mts';
import { NATIVE, read, workPath } from './tools/layout.mts';
import { fresh, planner } from './tools/mk.mts';

function temporary(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'prevue-native-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('source preparation leaves existing folders and linked worktrees untouched', t => {
  const dir = join(temporary(t), 'external', 'library');
  assert.equal(createCheckout(dir, 'target'), true);
  writeFileSync(join(dir, 'local'), 'preserve');
  assert.throws(() => createCheckout(dir, 'target'), { code: 'EEXIST' });
  writeFileSync(join(dir, '.git'), 'gitdir: elsewhere');
  assert.throws(() => createCheckout(dir, 'target'), { code: 'EEXIST' });
  assert.equal(read(join(dir, 'local')), 'preserve');
});

test('a new work directory resolves symlinked parents before computing compiler arguments', t => {
  const dir = temporary(t);
  symlinkSync(dir, join(dir, 'alias'));
  assert.equal(workPath(join(dir, 'alias/new/work')), join(realpathSync(dir), 'new/work'));
});

test('defaults, host targets and filegroups preserve source and include order', t => {
  const dir = temporary(t);
  for (const name of ['b.cpp', 'a.cpp', 'skip.cpp']) writeFileSync(join(dir, name), '');
  writeFileSync(join(dir, 'Android.bp'), `
    common = ["-DONE"]
    common += ["-DTWO"]
    cc_defaults { name: "base", cflags: common + ["-Wall"], target: { host: { cflags: ["-DHOST"] } } }
    filegroup { name: "sources", srcs: ["*.cpp"] }
    cc_library_headers { name: "dep", export_include_dirs: ["public"], export_header_lib_headers: ["dep"] }
    cc_library {
      name: "example", defaults: ["base"], srcs: [":sources"], exclude_srcs: ["skip.cpp"],
      header_libs: ["dep"], local_include_dirs: ["local"],
      cflags: select(arch(), { "arm": ["-DARM"], default: ["-DDEFAULT"], }),
      target: { linux: { cflags: ["-DLINUX"] } },
    }
  `);
  const plan = planner(dir)('example');
  assert.deepEqual(plan.srcs, [join(dir, 'a.cpp'), join(dir, 'b.cpp')]);
  assert.deepEqual(plan.inc.slice(1, 3), [join(dir, 'local'), join(dir, 'public')]);
  assert.deepEqual(plan.cpp.slice(-6), ['-DONE', '-DTWO', '-DHOST', '-DDEFAULT', '-DLINUX', '-std=gnu++23']);
});

test('object reuse requires the same toolchain and command key and every dependency', t => {
  const dir = temporary(t);
  const obj = join(dir, 'example.o');
  const header = join(dir, 'a.h');
  const source = join(dir, 'a.cpp');
  writeFileSync(source, '');
  writeFileSync(header, '');
  writeFileSync(obj + '.d', `${obj}: ${source} \\\n ${header}\n`);
  writeFileSync(obj + '.key', 'current');
  writeFileSync(obj, '');
  assert.equal(fresh(obj, 'current'), true);
  assert.equal(fresh(obj, 'changed'), false);
  utimesSync(obj, 100, 100);
  utimesSync(source, 90, 90);
  utimesSync(header, 110, 110);
  assert.equal(fresh(obj, 'current'), false);
  rmSync(header);
  assert.equal(fresh(obj, 'current'), false);
});

test('release values override inherited flags', t => {
  const root = temporary(t);
  for (const [name, state] of [['parent', 'ENABLED'], ['child', 'DISABLED']]) {
    const dir = join(root, name);
    mkdirSync(dir);
    const inherit = name === 'child' ? 'inherits: "parent"' : '';
    writeFileSync(join(dir, 'config.textproto'), `name: "${name}" ${inherit} aconfig_value_sets: "${name}_set"`);
    writeFileSync(join(dir, 'Android.bp'), `
      aconfig_values { name: "${name}_flags" }
      aconfig_value_set { name: "${name}_set", values: ["${name}_flags"] }
    `);
    writeFileSync(join(dir, 'flag.textproto'), `flag_value { package: "a.b" name: "switch" state: ${state} }`);
  }
  assert.equal(releaseFlags(root, 'parent').get('a.b.switch'), true);
  assert.equal(releaseFlags(root, 'child').get('a.b.switch'), false);
});

test('every flag sharing a constant function address receives the binary value', () => {
  const listing = '00000000000047a0 t _first\n00000000000047a0 T _second\n00000000000047b0 t _third';
  const values = symbolValues(listing, new Map([[0x47a0, true], [0x47b0, false]]));
  assert.deepEqual([...values], [['first', true], ['second', true], ['third', false]]);
});

test('binary constants override release flags, missing flags default to false', t => {
  const file = join(temporary(t), 'flags.aconfig');
  writeFileSync(file, 'package: "a.b"\nflag { name: "first"\n}\nflag { name: "second"\n}\nflag { name: "third"\n}');
  const header = aconfig('a.b', [file], new Map([['a_b_first', false]]), new Map([['a.b.first', true], ['a.b.second', true]]));
  assert.match(header, /#define A_B_FIRST 0\n#define A_B_SECOND 1\n#define A_B_THIRD 0/);
});

test('header generators preserve enum references, list properties and input label groups', () => {
  assert.match(aidl('package a; interface I { enum Mode { ON = 1, } const int X = Mode.ON; }'), /static_cast<int32_t>\(Mode::ON\)/);
  assert.match(sysprop('module: "a.b" prop { api_name: "items" type: StringList }'), /std::vector<std::optional<std::string>>/);
  const labels = inputLabels('#define BTN_A 1\n#define KEY_MAX 2\n#define FF_STATUS_TEST 3');
  assert.match(labels, /key_labels\[\] = \{\n        LABEL\(BTN_A\),/);
  assert.doesNotMatch(labels, /KEY_MAX/);
  assert.equal(labels.match(/FF_STATUS_TEST/g)?.length, 1);
});

test('the second link reads registrar classes, bare calls and arity overrides without mutating the first pass', () => {
  const table = registry('registrar\tcore\ta/B\nbare\ta/B.call([ILa/C;)I\narity\ta/B.other(J)V\t4\narity\ta/B.shorter()I\t1\n');
  assert.ok(table.classes.has('a.B'));
  assert.ok(!registry('').classes.has('a.B'));
  const methods = bindings('a.B', `
  static native int call(int[], a.C);
    descriptor: ([ILa/C;)I
  native void other(long);
    descriptor: (J)V
  native int shorter();
    descriptor: ()I`, table);
  assert.match(methods[0].code, /int \(\*\)\(jobject, jobject\)/);
  assert.match(methods[1].code, /gate_object\(self\), a0, 0\);/);
  assert.match(methods[2].code, /return jint\{\};/);
});

test('both added and missing undefined symbols stop the link', () => {
  checkUndefined('', '');
  assert.throws(() => checkUndefined('undefined symbol: extra', ''), /new extra/);
  const warnings = read(join(NATIVE, 'allowed_undefined.txt')).trimEnd().split('\n')
    .map(line => 'undefined symbol: ' + line.split('\t')[0]);
  checkUndefined(warnings.join('\n'));
  assert.throws(() => checkUndefined(warnings.slice(1).join('\n')), /gone/);
  assert.throws(() => checkUndefined(warnings.join('\n') + '\nundefined symbol: extra'), /new extra/);
});

test('the committed module registers the same methods as its table', t => {
  const dir = temporary(t);
  for (const name of ['native.js', 'native.wasm']) copyFileSync(join(NATIVE, 'dist', name), join(dir, name));
  execFileSync(process.execPath, [join(NATIVE, 'bridge/registry.cjs'), dir]);
  assert.deepEqual(readFileSync(join(dir, 'jni-registry.tsv')), readFileSync(join(NATIVE, 'dist/jni-registry.tsv')));
});
