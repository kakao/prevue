import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

BIND_CLASSES = [
    'android.graphics.Path', 'android.graphics.Paint',
    'android.os.SystemProperties', 'android.util.Log', 'android.view.MotionEvent',
    'android.graphics.ColorSpace$Rgb$Native', 'android.graphics.HardwareRenderer',
]

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'tools'))
import layout

out = layout.BRIDGE
out.mkdir(parents=True, exist_ok=True)
registry = out / 'jni-registry.tsv'
bare = set()
arity = {}
if registry.exists():
    for line in registry.read_text().splitlines():
        parts = line.split('\t')
        if parts[0] == 'bare': bare.add(parts[1])
        if parts[0] == 'arity': arity[parts[1]] = int(parts[2])
    for line in registry.read_text().splitlines():
        parts = line.split('\t')
        if parts[0] == 'registrar':
            owner = parts[2].replace('/', '.')
            if owner not in BIND_CLASSES: BIND_CLASSES.append(owner)
jar = layout.LAYOUTLIB_JAR
ctypes = dict(V='void', Z='jboolean', B='jbyte', C='jchar', S='jshort', I='jint', J='jlong', F='jfloat', D='jdouble')
jtypes = dict(V='void', Z='boolean', B='byte', C='char', S='short', I='int', J='long', F='float', D='double')


def split(descriptor):
    types, i = [], 0
    while i < len(descriptor):
        j = i
        while descriptor[j] == '[': j += 1
        j = descriptor.index(';', j) + 1 if descriptor[j] == 'L' else j + 1
        types.append(descriptor[i:j])
        i = j
    return types


def is_ref(t): return t[0] in 'L['


cpp = ['#include "jni_bridge.h"', '#include <cstdint>', 'extern "C" {']
java = ['package research;', 'import org.teavm.jso.JSBody;', 'public final class GeneratedBindings {']
bindings, manifest = [], []
for cls in BIND_CLASSES:
    listing = subprocess.check_output(['javap', '-p', '-s', '-classpath', str(jar), cls], text=True)
    for m in re.finditer(r'\n  ([^\n(]*)\bnative\b[^\n(]*\b(\w+)\([^\n]*\);\n\s+descriptor: (\S+)', listing):
        modifiers, name, desc = m.groups()
        static = 'static' in modifiers.split()
        args, result = desc[1:].split(')')
        params = split(args)
        owner = cls.replace('.', '/')
        key = owner + '.' + name + desc
        symbol = 'jni_' + hashlib.sha256((cls + '.' + name + desc).encode()).hexdigest()[:16]
        names = [f'a{i}' for i in range(len(params))]
        raw_params = ([] if static else ['jint self']) + [('jint' if is_ref(t) else ctypes[t]) + ' ' + n for t, n in zip(params, names)]
        is_bare = key in bare
        fn_params = ([] if is_bare else ['JNIEnv*', 'jobject']) + [('jobject' if is_ref(t) else ctypes[t]) for t in params]
        call_args = [] if is_bare else ['&gate_env', f'gate_class("{owner}")' if static else 'gate_object(self)']
        call_args += [f'gate_object({n})' if is_ref(t) else n for t, n in zip(params, names)]
        stub = False
        if key in arity:
            k = arity[key]
            if k > len(fn_params):
                fn_params += ['jint'] * (k - len(fn_params))
                call_args += ['0'] * (k - len(call_args))
            else:
                fn_params, call_args, stub = fn_params[:k], call_args[:k], True
        fn_result = 'jobject' if is_ref(result) else ctypes[result]
        raw_result = 'jint' if is_ref(result) else ctypes[result]
        call = f'reinterpret_cast<{"void" if stub else fn_result} (*)({", ".join(fn_params)})>(gate_lookup({json.dumps(key)}))({", ".join(call_args)})'
        if stub: body = call + ';' + ('' if result == 'V' else f' return {raw_result}{{}};')
        else: body = call + ';' if result == 'V' else ('return gate_handle(' + call + ');' if is_ref(result) else 'return ' + call + ';')
        cpp.append(f'{raw_result} {symbol}({", ".join(raw_params)}) {{ {body} }}')

        js_names = ([] if static else ['self']) + names
        js_call = f'globalThis.jni.native._{symbol}(' + ','.join(js_names) + ')'
        if result == 'Z': js_call = '!!' + js_call
        script = ('' if result == 'V' else 'return ') + js_call + ';'
        raw_jresult = 'int' if is_ref(result) else jtypes[result]
        raw_jparams = ([] if static else ['int self']) + [('int' if is_ref(t) else jtypes[t]) + ' ' + n for t, n in zip(params, names)]
        java.append('@JSBody(params={' + ','.join(json.dumps(n) for n in js_names) + '}, script=' + json.dumps(script) + ')')
        java.append(f'private static native {raw_jresult} raw_{symbol}({", ".join(raw_jparams)});')
        wrapper_params = ([] if static else ['Object self']) + [('Object' if is_ref(t) else jtypes[t]) + ' ' + n for t, n in zip(params, names)]
        wrapper_result = 'Object' if is_ref(result) else jtypes[result]
        passed = ([] if static else ['JniObjects.local(self)']) + [f'JniObjects.local({n})' if is_ref(t) else n for t, n in zip(params, names)]
        invoke = f'raw_{symbol}({", ".join(passed)})'
        lines = [f'public static {wrapper_result} {symbol}({", ".join(wrapper_params)}) {{', 'int frame = JniObjects.enter();', 'try {']
        if result == 'V': lines += [invoke + ';', 'JniObjects.rethrow();']
        else:
            lines += [f'{raw_jresult} result = {invoke};', 'JniObjects.rethrow();']
            lines.append('return JniObjects.get(result);' if is_ref(result) else 'return result;')
        lines += ['} finally { JniObjects.leave(frame); }', '}']
        java.extend(lines)
        bindings.append(f'{cls}.{name}{desc}\t{symbol}\t{"static" if static else "instance"}')
        manifest.append(dict(owner=cls, name=name, descriptor=desc, static=static, export='_' + symbol))
cpp.append('}')
java.append('}')
(out / 'GeneratedBindings.java').write_text('\n'.join(java) + '\n')
(out / 'bindings.cpp').write_text('\n'.join(cpp) + '\n')
(out / 'bindings.tsv').write_text('\n'.join(bindings) + '\n')
runtime = ['_gate_init', '_gate_register_all', '_gate_map_owner', '_gate_on_load', '_gate_method_pointer', '_gate_start_runtime', '_gate_call_class_init', '_gate_free', '_gate_render', '_gate_pending', '_gate_clear_pending', '_gate_registry',
           '_gate_motion_event_disposer', '_gate_initialize_ro_cpu_abilist', '_gate_rt_animations_enabled', '_gate_color_space_matches', '_malloc', '_free']
(out / 'exports.json').write_text(json.dumps(runtime + [m['export'] for m in manifest]))
counts = {cls: sum(m['owner'] == cls for m in manifest) for cls in BIND_CLASSES}
print(f'{len(manifest)} JNI bindings {counts}; original jar SHA256={hashlib.sha256(jar.read_bytes()).hexdigest()}')
