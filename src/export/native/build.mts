import { spawnSync } from 'node:child_process';
import {
  copyFileSync, existsSync, globSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { generate } from './bridge/generate.mts';
import { registrars } from './bridge/registrars.mts';
import { apply } from './tools/apply_patches.mts';
import {
  AOSP, BRIDGE, EM_CONFIG, EMSCRIPTEN, LAYOUTLIB_JAR, LIB, NATIVE, NODE, OUT, TOOLCHAIN, WORK,
  environment, read, run, sha256, sources,
} from './tools/layout.mts';
import { compile, includeFlags, planner, type Plan } from './tools/mk.mts';
import { prefixMaps } from './tools/wasm_overrides.mts';

const usage = `node src/export/native/build.mts [--out <폴더>]

HTML 내보내기에 쓰는 그리기 모듈(native.wasm)을 고정된 공개 AOSP 소스에서 만듭니다.
Linux x64 또는 macOS arm64에서 저장소의 .node-version에 맞는 Node.js, Git, curl,
tar(xz), patch, JDK 21 이상이 필요합니다. Emscripten은 내부에서 Python 3을 씁니다.
컴파일러용 Node.js와 Emscripten, layoutlib JAR은 고정된 해시로 받습니다.
중간 파일은 src/export/native/.work/에 둡니다. PREVUE_NATIVE_WORK로 변경할 수 있습니다.

기본 출력은 src/export/native/dist/입니다. CI의 Export native module이 다시 만든
네 파일과 다르면 머지를 막습니다. 교체할 때는 그 실행의 export-native 첨부 파일을 dist/에 풉니다.

빌드 조건
  - 서버와 픽셀이 같도록 aconfig/의 플래그를 layoutlib 바이너리에서 읽습니다.
  - Skia의 디버그 빌드를 막는 -DNDEBUG와 반환값 누락을 잡는 -Werror=return-type을 유지합니다.
  - 바이트 순서가 일치하도록 모든 모듈이 같은 SK_USER_CONFIG_HEADER를 사용합니다.
  - 첫 링크 결과에서 등록된 클래스와 호출 규약을 읽은 뒤 바인딩을 다시 만들고 링크합니다.

layoutlib 버전을 올릴 때
  1. 서버의 libs.versions.toml에 맞춰 sources.tsv의 AOSP 커밋과 build.mts의 JAR 해시를 바꿉니다.
  2. 소스를 준비하고 macOS에서 아래 명령으로 헤더를 갱신합니다.
     node src/export/native/tools/headers/regenerate.mts --library <libandroid_runtime.dylib> --build-release <platform/build/release> --release <이름>
     라이브러리는 layoutlib-runtime의 data/mac-arm/lib64/에 있습니다.
     17.1.0은 platform/build/release 커밋 1dd4bb079b8d의 cp4a를 사용합니다.
  3. 문맥이 짧은 패치도 올바른 위치에 적용됐는지 확인합니다.
  4. 다시 빌드한 모듈로 내보낸 화면이 서버와 픽셀까지 같은지 확인합니다.`;

const LIBRARIES = [
  'libandroid_runtime', 'libhwui', 'libminikin', 'libandroidfw', 'libinput',
  'libhostgraphics', 'libui-types', 'libskia', 'libharfbuzz_ng', 'libft2',
  'libicu_static', 'libicui18n', 'libicuuc', 'libicuuc_stubdata', 'libpng',
  'libjpeg', 'libwebp-decode', 'libwebp-encode', 'libwuffs_mirror_release_c', 'libexpat',
  'libz', 'libnativehelper', 'libutils', 'libutils_binder', 'libziparchive',
  'libincfs-utils', 'libcutils', 'libbase', 'fmtlib', 'liblog',
];
const WHOLE = ['libandroid_runtime', 'libhwui'];
const EMSCRIPTEN_BUILD = '6e9f6885cb17a3d6c8fd488a5cff730f50aba61d';
const NODE_VERSION = 'v24.24.0';
const LAYOUTLIB_SHA256 = '2b1b06df7dba7d448023305afcef7a97652a17dc3e0f531d61f01e652ce50bb1';
const PRODUCTS = ['native.wasm', 'native.js', 'jni-registry.tsv'];
const LICENSES: Record<string, string> = {
  'bionic': 'libc/NOTICE',
  'external/expat': 'COPYING',
  'external/fmtlib': 'NOTICE',
  'external/freetype': 'NOTICE',
  'external/googletest': 'LICENSE',
  'external/harfbuzz_ng': 'NOTICE src/ms-use/COPYING',
  'external/icu': 'LICENSE',
  'external/libjpeg-turbo': 'LICENSE.md README.ijg',
  'external/libpng': 'LICENSE',
  'external/libultrahdr': 'LICENSE',
  'external/perfetto': 'LICENSE',
  'external/skia': 'NOTICE modules/skcms/LICENSE',
  'external/vulkan-headers': 'LICENSE',
  'external/webp': 'NOTICE',
  'external/wuffs-mirror-release-c': 'LICENSE',
  'external/zlib': 'LICENSE',
  'frameworks/av': 'NOTICE',
  'frameworks/base': 'NOTICE',
  'frameworks/minikin': '../base/NOTICE',
  'frameworks/native': 'NOTICE',
  'hardware/libhardware': 'NOTICE',
  'libnativehelper': 'NOTICE',
  'system/core': 'libutils/NOTICE libcutils/NOTICE',
  'system/incremental_delivery': 'incfs/NOTICE',
  'system/libbase': 'NOTICE',
  'system/libziparchive': '../libbase/NOTICE',
  'system/logging': 'liblog/NOTICE'
};
const TOOLCHAIN_LICENSES = {
  'emscripten': 'LICENSE',
  'musl': 'system/lib/libc/musl/COPYRIGHT',
  'libcxx': 'system/lib/libcxx/LICENSE.TXT',
  'libcxxabi': 'system/lib/libcxxabi/LICENSE.TXT',
  'compiler-rt': 'system/lib/compiler-rt/LICENSE.TXT'
};
const tools: Record<string, { emscripten: string; emscriptenHash: string; node: string; nodeHash: string }> = {
  'linux-x64': {
    emscripten: `linux/${EMSCRIPTEN_BUILD}/wasm-binaries.tar.xz`,
    emscriptenHash: '7b073a102b07eca5a0fe344037681e53162639f3540432456874c0446a5e8fa7',
    node: 'linux-x64',
    nodeHash: 'e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17',
  },
  'darwin-arm64': {
    emscripten: `mac/${EMSCRIPTEN_BUILD}/wasm-binaries-arm64.tar.xz`,
    emscriptenHash: '8e91c0eca2b8728aa2babb32b805318eaf5e8d6652c6535163d0ea467a6d907c',
    node: 'darwin-arm64',
    nodeHash: 'b44dda7ea8b483f634fc68905757ce3f75f20a52467d748a12dfc364eb605960',
  },
};

export function createCheckout(dir: string, commit: string) {
  if (lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()
      && lstatSync(join(dir, '.git'), { throwIfNoEntry: false })?.isDirectory()) {
    const at = spawnSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
    if (at.status === 0 && at.stdout.trim() === commit) return false;
    rmSync(dir, { recursive: true });
  }
  mkdirSync(dirname(dir), { recursive: true });
  mkdirSync(dir);
  return true;
}

function checkout({ path, repository, commit, sparse }: ReturnType<typeof sources>[number]) {
  const dir = join(AOSP, path);
  if (!createCheckout(dir, commit)) return;
  const git = (...args: string[]) => run('git', args, dir);
  git('init', '-q');
  git('remote', 'add', 'origin', 'https://android.googlesource.com/' + repository);
  if (sparse.length) git('sparse-checkout', 'set', sparse[0].startsWith('/') ? '--no-cone' : '--cone', ...sparse);
  git('fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', commit);
  git('-c', 'advice.detachedHead=false', 'checkout', '-q', commit);
}

function download(url: string, expected: string, target: string) {
  if (existsSync(target) && sha256(readFileSync(target)) === expected) return;
  console.log('fetch', url);
  const draft = target + '.part';
  run('curl', ['-fsSL', '-o', draft, url]);
  const found = sha256(readFileSync(draft));
  if (found !== expected) throw new Error(`${url} is ${found}, expected ${expected}`);
  renameSync(draft, target);
}

function unpack(url: string, hash: string, folder: string) {
  const stamp = join(folder, '.sha256');
  if (existsSync(stamp) && read(stamp) === hash) return false;
  const archive = folder + '.tar.xz';
  download(url, hash, archive);
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder);
  run('tar', ['-xJf', archive, '-C', folder, '--strip-components', '1']);
  rmSync(archive);
  writeFileSync(stamp, hash);
  return true;
}

function prepare() {
  const machine = process.platform + '-' + process.arch;
  const tool = tools[machine];
  if (!tool) throw new Error(`no pinned Emscripten for ${machine}`);
  for (const source of sources()) {
    console.log('fetch', source.path);
    checkout(source);
  }
  unpack(`https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-${tool.node}.tar.xz`, tool.nodeHash, NODE);
  const changed = unpack('https://storage.googleapis.com/webassembly/emscripten-releases-builds/' + tool.emscripten,
    tool.emscriptenHash, TOOLCHAIN);
  if (changed || !existsSync(join(EMSCRIPTEN, 'node_modules'))) {
    run(join(NODE, 'bin/npm'), ['ci', '--omit=dev', '--ignore-scripts'], EMSCRIPTEN, environment());
  }
  writeFileSync(EM_CONFIG, [
    'NODE_JS = ' + JSON.stringify(join(NODE, 'bin/node')),
    'LLVM_ROOT = ' + JSON.stringify(join(TOOLCHAIN, 'bin')),
    'BINARYEN_ROOT = ' + JSON.stringify(TOOLCHAIN), '',
  ].join('\n'));
  const catalog = read(join(NATIVE, '../../server/gradle/libs.versions.toml'));
  const version = catalog.match(/^layoutlib = "([^"]+)"/m)?.[1];
  if (!version) throw new Error('Missing layoutlib version');
  download(`https://dl.google.com/dl/android/maven2/com/android/tools/layoutlib/layoutlib/${version}/layoutlib-${version}.jar`,
    LAYOUTLIB_SHA256, LAYOUTLIB_JAR);
}

function emxx(...args: string[]) {
  run(join(EMSCRIPTEN, 'em++'), args, undefined, environment());
}

function compat() {
  const includes = ['external/perfetto/include', 'frameworks/native/libs/tracing_perfetto/include', 'libnativehelper/include_jni'];
  mkdirSync(join(OUT, 'compat'), { recursive: true });
  const objects = globSync(join(NATIVE, 'compat/src/*.cpp')).sort().map(source => {
    const obj = join(OUT, 'compat', basename(source) + '.o');
    emxx('-std=gnu++20', '-O2', ...prefixMaps, '-c', source, '-o', obj, ...includes.map(path => '-I' + join(AOSP, path)));
    return obj;
  });
  const archive = join(LIB, 'libwasm_compat.a');
  rmSync(archive, { force: true });
  run(join(EMSCRIPTEN, 'emar'), ['rcs', archive, ...objects], undefined, environment());
}

function bridgeFlags(runtime: Plan, hwui: Plan) {
  const inc = [...new Set([...runtime.inc, ...hwui.inc])];
  return [...runtime.cpp.filter(flag => !/^-[Og]/.test(flag)), ...includeFlags({ inc, quote: hwui.quote })];
}

export function checkUndefined(log: string, list = read(join(NATIVE, 'allowed_undefined.txt'))) {
  const allowed = new Set(list.split('\n').filter(Boolean).map(line => line.split('\t')[0]));
  const found = new Set(Array.from(log.matchAll(/undefined symbol: (\S+)/g), m => m[1]));
  const added = [...found].filter(name => !allowed.has(name));
  const gone = [...allowed].filter(name => !found.has(name));
  if (added.length || gone.length) {
    throw new Error(`undefined symbols differ from allowed_undefined.txt: new ${added}, gone ${gone}\n${log.slice(0, 2000)}`);
  }
}

function link(flags: string[]) {
  const bridge = join(NATIVE, 'bridge');
  generate();
  registrars();
  for (const file of [join(bridge, 'jni_bridge.cpp'), join(BRIDGE, 'bindings.cpp')]) {
    emxx('-O2', ...flags, '-I' + bridge, '-I' + BRIDGE, '-c', file, '-o', join(BRIDGE, basename(file, '.cpp') + '.o'));
  }
  const libraries = (whole: boolean) => LIBRARIES.filter(name => WHOLE.includes(name) === whole).map(name => join(LIB, name + '.a'));
  const result = spawnSync(join(EMSCRIPTEN, 'em++'), [
    '-O2', '--no-entry', join(BRIDGE, 'jni_bridge.o'), join(BRIDGE, 'bindings.o'),
    '-Wl,--whole-archive', ...libraries(true), '-Wl,--no-whole-archive', ...libraries(false), join(LIB, 'libwasm_compat.a'),
    '-sEXPORTED_FUNCTIONS=@' + join(BRIDGE, 'exports.json'),
    '-sEXPORTED_RUNTIME_METHODS=FS,UTF8ToString,stringToNewUTF8,HEAP8,wasmTable',
    '-sSTACK_SIZE=1048576', '-sSTACK_OVERFLOW_CHECK=2', '-sALLOW_MEMORY_GROWTH=1', '-sMODULARIZE=1', '-sEXPORT_NAME=createNative',
    '-sENVIRONMENT=web,node', '-sERROR_ON_UNDEFINED_SYMBOLS=0', '-sWARN_ON_UNDEFINED_SYMBOLS=1', '-o', join(BRIDGE, 'native.js'),
  ], { env: environment(), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr);
  checkUndefined(result.stderr);
  run(join(NODE, 'bin/node'), [join(bridge, 'registry.cjs'), BRIDGE]);
}

async function build() {
  apply();
  const plan = planner();
  const used = new Set<string>();
  for (const name of LIBRARIES) {
    for (const header of await compile(name, plan(name))) used.add(header);
  }
  compat();
  const flags = bridgeFlags(plan('libandroid_runtime'), plan('libhwui'));
  rmSync(BRIDGE, { recursive: true, force: true });
  link(flags);
  link(flags);
  return used;
}

function components(files: Set<string>) {
  const paths = sources().map(({ path }) => path).sort((a, b) => b.length - a.length);
  const used = new Set<string>();
  for (const file of files) {
    if (!file.startsWith(AOSP + sep)) continue;
    const inside = relative(AOSP, file);
    const component = paths.find(path => inside.startsWith(path + sep));
    if (!component) throw new Error(`${file} belongs to no line of sources.tsv`);
    if (!Object.hasOwn(LICENSES, component)) throw new Error('no license file is named for ' + component);
    used.add(component);
  }
  return [...used].sort();
}

function writeLicenses(file: string, headers: Set<string>) {
  const notices = new Map<string, Set<string>>();
  function add(component: string, path: string) {
    const text = read(path).replace(/^\n+|\n+$/g, '');
    const names = notices.get(text) ?? new Set<string>();
    names.add(component);
    notices.set(text, names);
  }
  for (const component of components(headers)) {
    for (const path of LICENSES[component].split(' ')) add(component, join(AOSP, component, path));
  }
  for (const [name, path] of Object.entries(TOOLCHAIN_LICENSES)) add(name, join(EMSCRIPTEN, path));
  const rule = '='.repeat(80);
  const sections = Array.from(notices, ([text, names]) => `${rule}\n${[...names].join(', ')}\n${rule}\n\n${text}\n`);
  writeFileSync(file, 'native.wasm contains code from the components below.\n\n' + sections.join('\n'));
}

async function main() {
  const { values } = parseArgs({ options: { out: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  if (values.help) {
    console.log(usage);
    return;
  }
  const out = resolve(values.out ?? join(NATIVE, 'dist'));
  prepare();
  const used = await build();
  for (const name of PRODUCTS) {
    const bytes = readFileSync(join(BRIDGE, name));
    if ([homedir(), WORK, NATIVE].some(path => bytes.includes(path))) throw new Error(name + ' contains a path of this computer');
  }
  mkdirSync(out, { recursive: true });
  writeLicenses(join(out, 'LICENSES.txt'), used);
  for (const name of PRODUCTS) {
    copyFileSync(join(BRIDGE, name), join(out, name));
    console.log(sha256(readFileSync(join(out, name))), name);
  }
}

if (import.meta.main) await main();
