import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BRIDGE, LAYOUTLIB_JAR, output, read, sha256 } from '../tools/layout.mts';

const initial = [
  'android.graphics.Path', 'android.graphics.Paint', 'android.os.SystemProperties', 'android.util.Log',
  'android.view.MotionEvent', 'android.graphics.ColorSpace$Rgb$Native', 'android.graphics.HardwareRenderer',
];

const runtime = [
  '_gate_init', '_gate_register_all', '_gate_map_owner', '_gate_on_load', '_gate_method_pointer',
  '_gate_start_runtime', '_gate_call_class_init', '_gate_free', '_gate_pending', '_gate_clear_pending',
  '_gate_registry', '_gate_motion_event_disposer', '_gate_initialize_ro_cpu_abilist', '_gate_rt_animations_enabled',
  '_gate_color_space_matches', '_malloc', '_free',
];

const types: Record<string, string> = {
  V: 'void', Z: 'jboolean', B: 'jbyte', C: 'jchar', S: 'jshort', I: 'jint', J: 'jlong', F: 'jfloat', D: 'jdouble',
};

export function registry(text: string) {
  const classes = new Set(initial);
  const bare = new Set<string>();
  const arity = new Map<string, number>();
  for (const row of text.split('\n')) {
    const [kind, key, value] = row.split('\t');
    if (kind === 'registrar') classes.add(value.replaceAll('/', '.'));
    if (kind === 'bare') bare.add(key);
    if (kind === 'arity') arity.set(key, Number(value));
  }
  return { classes, bare, arity };
}

function reference(type: string) {
  return type.startsWith('L') || type.startsWith('[');
}

export function bindings(cls: string, listing: string, table: ReturnType<typeof registry>) {
  const owner = cls.replaceAll('.', '/');
  const methods = /\n  ([^\n(]*)\bnative\b[^\n(]*\b(\w+)\([^\n]*\);\n\s+descriptor: (\S+)/g;
  return Array.from(listing.matchAll(methods), ([, modifiers, name, descriptor]) => {
    const isStatic = modifiers.split(/\s+/).includes('static');
    const [args, result] = descriptor.slice(1).split(')');
    const params = args.match(/\[*(?:L[^;]+;|[ZBCSIJFD])/g) ?? [];
    if (params.join('') !== args) throw new Error(`Invalid descriptor: ${descriptor}`);
    const key = owner + '.' + name + descriptor;
    const symbol = 'jni_' + sha256(cls + '.' + name + descriptor).slice(0, 16);
    const raw = isStatic ? [] : ['jint self'];
    const native = table.bare.has(key) ? [] : ['JNIEnv*', 'jobject'];
    const call = table.bare.has(key) ? [] : ['&gate_env', isStatic ? `gate_class("${owner}")` : 'gate_object(self)'];
    params.forEach((type, i) => {
      raw.push(`${reference(type) ? 'jint' : types[type]} a${i}`);
      native.push(reference(type) ? 'jobject' : types[type]);
      call.push(reference(type) ? `gate_object(a${i})` : `a${i}`);
    });
    const arity = table.arity.get(key);
    const stub = arity !== undefined && arity <= native.length;
    if (arity !== undefined) {
      while (native.length < arity) {
        native.push('jint');
        call.push('0');
      }
      native.length = call.length = arity;
    }
    const returns = reference(result) ? 'jint' : types[result];
    const target = stub ? 'void' : reference(result) ? 'jobject' : types[result];
    const invoke = `reinterpret_cast<${target} (*)(${native.join(', ')})>(gate_lookup(${JSON.stringify(key)}))(${call.join(', ')})`;
    let body = invoke + ';';
    if (result !== 'V') {
      if (stub) body += ` return ${returns}{};`;
      else body = reference(result) ? `return gate_handle(${invoke});` : 'return ' + body;
    }
    return { symbol, code: `${returns} ${symbol}(${raw.join(', ')}) { ${body} }` };
  });
}

export function generate() {
  mkdirSync(BRIDGE, { recursive: true });
  const file = join(BRIDGE, 'jni-registry.tsv');
  const table = registry(existsSync(file) ? read(file) : '');
  const cpp = ['#include "jni_bridge.h"', '#include <cstdint>', 'extern "C" {'];
  const symbols = [...runtime];
  for (const cls of table.classes) {
    const listing = output('javap', ['-p', '-s', '-classpath', LAYOUTLIB_JAR, cls]);
    for (const { code, symbol } of bindings(cls, listing, table)) {
      cpp.push(code);
      symbols.push('_' + symbol);
    }
  }
  writeFileSync(join(BRIDGE, 'bindings.cpp'), [...cpp, '}', ''].join('\n'));
  writeFileSync(join(BRIDGE, 'exports.json'), '[' + symbols.map(s => JSON.stringify(s)).join(', ') + ']');
  console.log(`${symbols.length - runtime.length} JNI bindings in ${table.classes.size} classes`);
}
