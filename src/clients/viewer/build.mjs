import { localPages } from './local-page.mjs';
import { build, normalizePath } from 'vite';
import { readFile, readdir, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkChunkNames, moduleStyles, servedDuringPreparation, styleLinks } from './chunk-names.mjs';
import { generateState } from './generate-state.mjs';
import { generateDevices } from './generate-devices.mjs';

const source = dirname(fileURLToPath(import.meta.url));
const outAt = process.argv.indexOf('--out');
const destination = outAt > 0 ? resolve(process.argv[outAt + 1]) : resolve(source, '../../../build/plugin/viewer');
const check = process.argv.includes('--check');
const temporary = await mkdtemp(join(tmpdir(), 'prevue-viewer-'));
const server = await mkdtemp(join(tmpdir(), 'prevue-prerender-'));
const runtimeDir = normalizePath(join(source, 'src/app/runtime')) + '/';
const runtime = ['access', 'pictures', 'api', 'store', 'strings', 'messages', 'capsule', 'motion', 'resize-scene', 'devices', 'input'];
const messages = normalizePath(join(source, 'src/shared/i18n/messages.ts'));
const entryOf = name => name === 'messages' ? messages : `${runtimeDir}${name}.ts`;
const separate = id => id.startsWith(runtimeDir) || id === messages;
const separatePath = id => id === messages ? './js/messages.js' : './js/' + id.slice(runtimeDir.length).replace(/\.ts$/, '.js');

const browserOnly = {
  name: 'prevue-viewer-only',
  generateBundle(_, bundle) {
    for (const chunk of Object.values(bundle)) {
      if (chunk.type !== 'chunk') continue;
      for (const id of chunk.moduleIds) {
        if (/\/src\/clients\/(?:sdk\/src\/)?agent\//.test(id)) throw Error(`뷰어 번들에 에이전트 모듈이 있다: ${id}`);
      }
    }
  },
};

async function files(directory, prefix = '') {
  return (await Promise.all((await readdir(directory, { withFileTypes: true })).map(async entry => {
    const name = prefix + entry.name;
    return entry.isDirectory() ? files(join(directory, entry.name), name + '/') : [name];
  }))).flat().sort();
}

try {
  await generateState(check);
  await generateDevices(check);
  await build({
    configFile: false,
    plugins: [browserOnly],
    root: source,
    publicDir: false,
    build: {
      outDir: temporary,
      emptyOutDir: false,
      target: 'es2022',
      minify: true,
      lib: {
        entry: { viewer: join(source, 'src/app/main.tsx'), 'preparation-start': join(source, 'src/app/preparation/entry-start.ts'), 'preparation-scene': join(source, 'src/app/preparation/entry-scene.ts') },
        formats: ['es'],
        fileName: (_, name) => `js/${name}.js`,
        cssFileName: moduleStyles,
      },
      rolldownOptions: {
        external: separate,
        preserveEntrySignatures: 'allow-extension',
        output: {
          paths: id => separate(id) ? separatePath(id) : id,
          minify: true,
          chunkFileNames: 'js/[name].js',
          codeSplitting: { groups: [{ name: 'react', test: /node_modules/ }] },
        },
      },
    },
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  });
  const mainChunks = new Set(await files(temporary));
  if (!mainChunks.has(`${moduleStyles}.css`)) throw Error('뷰어 CSS Modules 출력이 없다');
  for (const name of runtime) if (mainChunks.has(`js/${name}.js`)) throw Error(`번들 청크와 런타임 모듈의 이름이 겹친다: js/${name}.js`);
  for (const name of runtime) await build({
    configFile: false,
    plugins: [browserOnly],
    root: source,
    publicDir: false,
    logLevel: 'warn',
    build: {
      outDir: temporary,
      emptyOutDir: false,
      target: 'es2022',
      minify: true,
      lib: { entry: entryOf(name), formats: ['es'], fileName: () => `js/${name}.js` },
      rolldownOptions: {
        external: id => separate(id) && id !== entryOf(name),
        output: { minify: true, paths: id => separate(id) ? separatePath(id) : id },
      },
    },
  });
  await build({
    configFile: false,
    plugins: [browserOnly],
    root: source,
    publicDir: false,
    logLevel: 'warn',
    ssr: { noExternal: true },
    build: { ssr: join(source, 'src/app/prerender.tsx'), outDir: server, emptyOutDir: true, target: 'node22', minify: false,
      rolldownOptions: { output: { entryFileNames: 'prerender.mjs' } } },
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  });
  const { prerendered } = await import(pathToFileURL(join(server, 'prerender.mjs')).href);
  const { prepHtml, ...shells } = prerendered();
  await build({
    configFile: false,
    plugins: [browserOnly],
    root: source,
    publicDir: false,
    logLevel: 'warn',
    build: {
      outDir: server,
      emptyOutDir: false,
      target: 'es2022',
      minify: true,
      lib: { entry: join(source, 'src/app/preparation/bootstrap.ts'), formats: ['iife'], name: 'PrevuePrepBoot', fileName: () => 'prep-boot.js' },
    },
    define: { __PREP_HTML__: JSON.stringify(prepHtml) },
  });
  shells.prepare = `<script>${(await readFile(join(server, 'prep-boot.js'), 'utf8')).trim()}</script>`;
  const built = new Set(await files(temporary));
  for (const name of await files(join(source, 'static'))) {
    if (built.has(name)) throw Error(`빌드 출력과 정적 파일의 이름이 겹친다: ${name}`);
    await mkdir(dirname(join(temporary, name)), { recursive: true });
    let body = await readFile(join(source, 'static', name));
    if (name === 'index.html' || name === 'prepare.html') {
      let html = body.toString('utf8');
      const slots = { styles: styleLinks(name), ...(name === 'index.html' ? shells : {}) };
      for (const [slot, markup] of Object.entries(slots)) {
        if (!html.includes(`<!-- prerender:${slot} -->`)) throw Error(`${name} 에 prerender:${slot} 자리가 없다`);
        html = html.replace(`<!-- prerender:${slot} -->`, () => markup);
      }
      body = Buffer.from(html);
    }
    await writeFile(join(temporary, name), body);
  }
  for (const name of await files(join(source, 'assets'))) {
    if (built.has(name)) throw Error(`빌드 출력과 정적 파일의 이름이 겹친다: ${name}`);
    await mkdir(dirname(join(temporary, name)), { recursive: true });
    await writeFile(join(temporary, name), await readFile(join(source, 'assets', name)));
  }
  await localPages(source, temporary);
  const expected = await files(temporary);
  checkChunkNames(expected, runtime);
  const reached = new Set(), pending = ['js/preparation-start.js'];
  while (pending.length) {
    const name = pending.pop();
    if (reached.has(name)) continue;
    reached.add(name);
    if (!servedDuringPreparation(name)) throw Error(`준비 페이지가 준비 서버가 내주지 않는 ${name} 을 부른다`);
    const code = await readFile(join(temporary, name), 'utf8');
    for (const [, path] of code.matchAll(/(?:from|import)\s*["'](\.\/[^"']+)["']/g)) pending.push(posix.join(posix.dirname(name), path));
  }
  const actual = await files(destination).catch(() => []);
  const changed = [];
  for (const name of new Set([...expected, ...actual])) {
    const want = expected.includes(name) ? await readFile(join(temporary, name)) : null;
    const have = await readFile(join(destination, name)).catch(() => null);
    if ((want && have && want.equals(have)) || (!want && !have)) continue;
    changed.push(name);
    if (!check) {
      if (!want) await rm(join(destination, name));
      else { await mkdir(dirname(join(destination, name)), { recursive: true }); await writeFile(join(destination, name), want); }
    }
  }
  if (check && changed.length) throw Error(`뷰어 생성물이 원본과 다르다(${destination}): ${changed.join(', ')}`);
  console.log(check ? '뷰어 생성물이 원본과 맞다' : `뷰어 생성물 ${changed.length}개를 갱신했다`);
} finally {
  await rm(temporary, { recursive: true, force: true });
  await rm(server, { recursive: true, force: true });
}
