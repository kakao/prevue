from pathlib import Path
import re
import subprocess
import sys

here = Path(__file__).resolve().parent
sys.path.insert(0, str(here.parent / 'tools'))
import layout

out = layout.BRIDGE
out.mkdir(parents=True, exist_ok=True)
listing = subprocess.check_output(['java', str(here / 'NativeClasses.java'), str(layout.LAYOUTLIB_JAR)], text=True)
classes = [line.split('\t') for line in listing.splitlines() if line]
src = ''.join((layout.AOSP / 'frameworks/base' / p).read_text()
              for p in ['core/jni/platform/host/HostRuntime.cpp', 'libs/hwui/apex/LayoutlibLoader.cpp'])
functions = dict(re.findall(r'\{"([\w.$]+)",\s*REG_JNI\((\w+)\)\}', src))
nm = layout.EMSDK / 'upstream/bin/llvm-nm'
namespaced = {}
for lib in ['libandroid_runtime.a', 'libhwui.a']:
    for line in subprocess.check_output([str(nm), '--defined-only', '-g', str(layout.LIB / lib)], text=True, stderr=subprocess.DEVNULL).splitlines():
        m = re.search(r' T _Z(N7android)?\d+(register_\w+?)E?P7_JNIEnv$', line)
        if m: namespaced[m.group(2)] = bool(m.group(1))
decls, rows = [], []
for kind, name in classes:
    fn = functions.get(name)
    if fn is None or fn not in namespaced: raise SystemExit(f'no registration function for {name} ({fn})')
    decls.append(f'namespace android {{ int {fn}(JNIEnv*); }}' if namespaced[fn] else f'int {fn}(JNIEnv*);')
    rows.append(f'    {{"{name}", {"android::" if namespaced[fn] else ""}{fn}}},')
text = '' + '\n'.join(sorted(set(decls))) + \
    '\nstruct Registrar { const char* name; int (*fn)(JNIEnv*); };\nstatic const Registrar registrars[] = {\n' + '\n'.join(rows) + '\n};\n'
(out/'registrars.inc').write_text(text)
print(f'{len(rows)} registrars ({sum(k == "CORE_CLASS_NATIVES" for k, _ in classes)} core, {sum(k == "GRAPHICS_CLASS_NATIVES" for k, _ in classes)} graphics)')
