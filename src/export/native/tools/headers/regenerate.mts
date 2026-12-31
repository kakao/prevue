import { globSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { AOSP, NATIVE, read } from '../layout.mts';
import { aconfig, constants } from './aconfig_from_binary.mts';
import { aidl } from './aidl_stub.mts';
import { inputLabels } from './input_labels.mts';
import { releaseFlags } from './release_flags.mts';
import { sysprop } from './sysprop_stub.mts';

const base = join(AOSP, 'frameworks/base');
const platform = join(AOSP, 'frameworks/native');
const enums = [
  'FocusDirection', 'IInputConstants', 'InputConfig', 'InputEventInjectionResult', 'InputEventInjectionSync',
  'MotionEventFlag', 'PointerCaptureMode', 'PointerIconType',
];

function find(pattern: string) {
  const [path] = globSync(pattern);
  if (!path) throw new Error('Missing input: ' + pattern);
  return read(path);
}

async function regenerate(library: string, root: string, release: string) {
  const flags = releaseFlags(root, release);
  const binary = await constants(library);
  const declarations = {
    'android.content.res': [join(base, 'core/java/android/content/res/flags.aconfig')],
    'android.view.accessibility': [join(base, 'core/java/android/view/accessibility/flags/accessibility_flags.aconfig')],
    'com.android.graphics.hwui.flags': [join(base, 'libs/hwui/aconfig/hwui_flags.aconfig')],
    'com.android.graphics.libgui.flags': [join(platform, 'libs/gui/libgui_flags.aconfig')],
    'com.android.graphics.surfaceflinger.flags': [join(platform, 'services/surfaceflinger/surfaceflinger_flags_new.aconfig')],
    'com.android.input.flags': [join(platform, 'libs/input/input_flags.aconfig')],
    'com.android.text.flags': globSync(join(base, 'core/java/android/text/flags/*.aconfig')).sort(),
  };
  const headers = new Map<string, string>();
  for (const [pkg, files] of Object.entries(declarations)) {
    if (!files.length) throw new Error('Missing declarations for ' + pkg);
    headers.set('aconfig/' + pkg.replaceAll('.', '_') + '.h', aconfig(pkg, files, binary, flags));
  }
  for (const name of enums) {
    headers.set(`gen/android/os/${name}.h`, aidl(find(join(platform, `libs/**/android/os/${name}.aidl`))));
  }
  headers.set('gen/HWUIProperties.sysprop.h', sysprop(find(join(base, 'libs/hwui/**/HWUIProperties.sysprop'))));
  const linux = join(AOSP, 'bionic/libc/kernel/uapi/linux');
  headers.set('gen/input.h-labels.h', inputLabels(read(join(linux, 'input-event-codes.h')) + read(join(linux, 'input.h'))));
  for (const [name, content] of headers) {
    const path = join(NATIVE, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
    console.log(name);
  }
}

const { values } = parseArgs({ options: {
  library: { type: 'string' }, 'build-release': { type: 'string' }, release: { type: 'string' }, help: { type: 'boolean', short: 'h' },
} });
if (values.help || !values.library || !values['build-release'] || !values.release) {
  console.error('macOS: regenerate.mts --library <libandroid_runtime.dylib> --build-release <platform/build/release> --release <name>');
  process.exitCode = values.help ? 0 : 2;
} else {
  await regenerate(values.library, values['build-release'], values.release);
}
