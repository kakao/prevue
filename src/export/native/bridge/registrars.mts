import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AOSP, BRIDGE, LAYOUTLIB_JAR, LIB, TOOLCHAIN, output, read } from '../tools/layout.mts';

export function registrars() {
  const listing = output('java', [join(import.meta.dirname, 'NativeClasses.java'), LAYOUTLIB_JAR]);
  const classes = listing.trimEnd().split('\n').map(row => row.split('\t'));
  const sources = ['core/jni/platform/host/HostRuntime.cpp', 'libs/hwui/apex/LayoutlibLoader.cpp']
    .map(path => read(join(AOSP, 'frameworks/base', path))).join('');
  const functions = new Map(Array.from(sources.matchAll(/\{"([\w.$]+)",\s*REG_JNI\((\w+)\)\}/g), m => [m[1], m[2]]));
  const namespaced = new Map<string, boolean>();
  for (const lib of ['libandroid_runtime.a', 'libhwui.a']) {
    const symbols = output(join(TOOLCHAIN, 'bin/llvm-nm'), ['--defined-only', '-g', join(LIB, lib)]);
    for (const match of symbols.matchAll(/ T _Z(N7android)?\d+(register_\w+?)E?P7_JNIEnv$/gm)) {
      namespaced.set(match[2], Boolean(match[1]));
    }
  }
  const declarations = new Set<string>();
  const rows = classes.map(([, name]) => {
    const fn = functions.get(name);
    if (!fn || !namespaced.has(fn)) throw new Error(`no registration function for ${name} (${fn})`);
    const android = namespaced.get(fn);
    const declaration = `int ${fn}(JNIEnv*);`;
    declarations.add(android ? `namespace android { ${declaration} }` : declaration);
    return `    {"${name}", ${android ? 'android::' : ''}${fn}},`;
  });
  writeFileSync(join(BRIDGE, 'registrars.inc'), [
    ...[...declarations].sort(), 'struct Registrar { const char* name; int (*fn)(JNIEnv*); };',
    'static const Registrar registrars[] = {', ...rows, '};', '',
  ].join('\n'));
  console.log(`${rows.length} registrars`);
}
