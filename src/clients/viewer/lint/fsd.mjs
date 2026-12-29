import fs from 'node:fs';
import path from 'node:path';
import fsd from '@feature-sliced/steiger-plugin';
import { linter, processScopedConfiguration } from 'steiger';

const sliced = new Set(['pages', 'widgets', 'features', 'entities']);
export const layers = new Set(['app', ...sliced, 'shared']);

function withSegment(slice) {
  if (slice.type !== 'folder' || slice.children.some(item => path.parse(item.path).name === 'model')) return slice;
  // 외부: Steiger는 표준 세그먼트가 없으면 index.ts만 가진 슬라이스도 슬라이스 그룹으로 읽는다.
  const model = { type: 'folder', path: path.join(slice.path, 'model'), children: [] };
  return { ...slice, children: [...slice.children, model] };
}

function viewerLayers(root) {
  const children = [];
  const legacy = [];
  const app = { type: 'folder', path: path.join(root.path, 'app'), children: [] };
  for (const layer of root.children) {
    const name = path.basename(layer.path);
    if (!layers.has(name)) legacy.push(layer);
    else if (name === 'app') app.children.push(...layer.children);
    else if (sliced.has(name)) children.push({ ...layer, children: layer.children.map(withSegment) });
    else children.push(layer);
  }
  if (legacy.length) app.children.push({ type: 'folder', path: path.join(app.path, '__legacy__'), children: legacy });
  return { ...root, children: [...children, app] };
}

const rules = {
  'fsd/forbidden-imports': 'error',
  'fsd/no-public-api-sidestep': 'error',
  'fsd/no-segments-on-sliced-layers': 'error',
};
const plugin = {
  ...fsd.plugin,
  ruleDefinitions: fsd.plugin.ruleDefinitions.filter(rule => rule.name in rules).map(rule => ({
    ...rule, check: (root, options) => rule.check(viewerLayers(root), options),
  })),
};
const config = processScopedConfiguration([plugin, { rules }], null);

export async function fsdFindings(dir) {
  const src = path.join(dir, 'src');
  if (!fs.existsSync(src) || !fs.readdirSync(src).some(name => layers.has(name))) return [];
  const out = [];
  for (const layer of sliced) {
    const folder = path.join(src, layer);
    if (!fs.existsSync(folder)) continue;
    for (const slice of fs.readdirSync(folder, { withFileTypes: true })) {
      const base = path.join(folder, slice.name);
      if (!slice.isDirectory() || !fs.existsSync(path.join(base, 'index.ts'))) {
        out.push([base, 1, 'fsd/public-api', '슬라이스마다 공개 진입점 index.ts 를 둔다']);
      } else if (fs.existsSync(path.join(base, '@x'))) {
        out.push([base, 1, 'fsd/forbidden-imports', '동급 슬라이스는 @x 대신 상위 레이어에서 조합한다']);
      }
    }
  }
  const diagnostics = await linter.run(src, { config });
  const position = d => JSON.stringify([d.location.path, d.location.start]);
  const forbidden = new Set(diagnostics.filter(d => d.ruleName === 'fsd/forbidden-imports').map(position));
  for (const issue of diagnostics) {
    const { location, ruleName, message } = issue;
    if (ruleName === 'fsd/no-public-api-sidestep' && forbidden.has(position(issue))) continue;
    out.push([location.path, location.start?.line ?? 1, ruleName, message]);
  }
  return out;
}
