import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { isSliced, layerSequence, resolveImport } from '@feature-sliced/filesystem';
import { linter, processScopedConfiguration } from 'steiger';

const layers = new Set(['app', 'pages', 'widgets', 'features', 'entities', 'shared']);

function location(src, file) {
  const [name, slice] = path.relative(src, file).split(path.sep);
  const layer = name;
  return { layer, slice: isSliced(layer) ? slice : null };
}

function violation(from, to, target, src) {
  if (from.layer === to.layer) return from.slice !== to.slice ? 'fsd/forbidden-imports' : null;
  if (layerSequence.indexOf(from.layer) < layerSequence.indexOf(to.layer)) return 'fsd/forbidden-imports';
  if (to.slice && target !== path.join(src, to.layer, to.slice, 'index.ts')) return 'fsd/no-public-api-sidestep';
}

function* files(folder) {
  for (const child of folder.children) {
    if (child.type === 'folder') yield* files(child);
    else yield child.path;
  }
}

function boundaries(root) {
  const diagnostics = [];
  const src = root.path;
  const config = path.resolve(src, '../tsconfig.json');
  const options = fs.existsSync(config) ? ts.readConfigFile(config, ts.sys.readFile).config.compilerOptions ?? {} : {};
  const { options: compiler } = ts.convertCompilerOptionsFromJson(options, path.dirname(config));
  for (const layer of root.children) {
    const name = path.basename(layer.path);
    if (!layers.has(name) || !isSliced(name)) continue;
    for (const slice of layer.children) {
      if (slice.type !== 'folder' || !slice.children.some(c => c.type === 'file' && path.basename(c.path) === 'index.ts')) {
        diagnostics.push({ code: 'fsd/public-api', message: '슬라이스마다 공개 진입점 index.ts 를 둔다', location: { path: slice.path } });
      }
    }
  }
  for (const file of files(root)) {
    if (!/\.(?:[cm]?[jt]s|[jt]sx)$/.test(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    const from = location(src, file);
    if (!layers.has(from.layer)) continue;
    for (const { fileName, pos } of ts.preProcessFile(text, true, true).importedFiles) {
      const spec = fileName.split(/[?#]/)[0];
      const target = resolveImport(spec, file, compiler, ts.sys.fileExists, ts.sys.directoryExists)
        ?? (spec.startsWith('.') ? path.resolve(path.dirname(file), spec) : null);
      if (!target?.startsWith(src + path.sep)) continue;
      const to = location(src, target);
      if (!layers.has(to.layer)) continue;
      const code = violation(from, to, target, src);
      if (!code) continue;
      const line = text.slice(0, pos).split('\n').length;
      diagnostics.push({ code, message: fileName, location: { path: file, start: { line } } });
    }
  }
  return { diagnostics };
}

const plugin = {
  meta: { name: 'viewer', version: '1' },
  ruleDefinitions: [{ name: 'fsd/boundaries', check: boundaries }],
};
const config = processScopedConfiguration([plugin, { rules: { 'fsd/boundaries': 'error' } }], null);

export function layerFindings(dir, files) {
  return files.filter(file => {
    const [folder, layer] = path.relative(dir, file).split(path.sep);
    return folder === 'src' && !layers.has(layer);
  }).map(file => [file, 1, 'fsd/layer', '원본은 app, pages, widgets, features, entities, shared 중 한 곳에 둔다']);
}

export async function fsdFindings(dir) {
  const src = path.join(dir, 'src');
  if (!fs.existsSync(src) || !fs.readdirSync(src).some(name => layers.has(name))) return [];
  const issues = await linter.run(src, { config });
  return issues.map(({ location, code, message }) => [location.path, location.start?.line ?? 1, code, message]);
}
