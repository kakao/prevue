import { existsSync, globSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const server = 'src/server';
export const build = 'build/lint';
export const configPath = 'tools/lint/detekt.yml';
export const seeds = 'tests/lint/layer';

export function readLayers(properties: string) {
  let value = '';
  for (const line of properties.split(/\r?\n/)) {
    const match = /^\s*prevue\.layers(?:\s*[=:]\s*|\s+)(.*)$/.exec(line);
    if (match) value = match[1];
  }
  const layers = value.split(',').map(s => s.trim()).filter(Boolean);
  if (!layers.length) throw Error('prevue.layers 가 없다');
  return layers;
}

const modules = readLayers(readFileSync(resolve(import.meta.dirname, '../..', server, 'gradle.properties'), 'utf8'));
const all = [...modules, 'inbound/watcher'];
const sourceRoot = (name: string, set = 'main') => `${server}/${name}/src/${set}/kotlin/`;
const testSets = [
  ['inbound/watcher', 'test'],
  ...['app', 'fake', ...modules].flatMap(name => [[name, 'test'], [name, 'integrationTest']]),
  ['fake', 'main'],
];
export const roots = [...all, 'app', 'build-logic'].map(name => sourceRoot(name)).concat(sourceRoot('app', 'bridge'));
export const testRoots = testSets.map(([name, set]) => sourceRoot(name, set));
const oldModules = ['application', 'infrastructure', 'entity', 'domain', 'json', 'adapter/infra', 'adapter/entry', 'app', 'api', 'infra', ...modules];
export const oldRoots = [
  ...['api', 'infra', 'daemon', 'application', 'infrastructure'].map(name => sourceRoot(name)),
  'src/clients/watcher/src/main/kotlin/', sourceRoot('daemon', 'bridge'),
  ...[...oldModules, 'daemon', 'build-logic', 'adapter'].map(name => `plugin/daemon/${name}/src/main/kotlin/`),
  'plugin/daemon/daemon/src/bridge/kotlin/', 'plugin/daemon/app/src/bridge/kotlin/',
  ...['plugin/daemon/', 'plugin/', ''].flatMap(prefix => [prefix + 'src/main/kotlin/', prefix + 'src/bridge/kotlin/']),
];
export const oldTests = [
  sourceRoot('api', 'test'), sourceRoot('infra', 'test'), 'src/clients/watcher/src/test/kotlin/',
  sourceRoot('daemon', 'test'), sourceRoot('daemon', 'integrationTest'),
  ...[...testSets, ['api', 'test'], ['infra', 'test'], ['daemon', 'test'], ['daemon', 'integrationTest']]
    .map(([name, set]) => `plugin/daemon/${name}/src/${set}/kotlin/`),
];

export function kotlinFiles(dirs: string[]) {
  return dirs.flatMap(dir => globSync(join(dir, '**/*.kt'))).sort();
}

export function reportPath(name: string, set: string) {
  return `${server}/${build}/${name}/reports/detekt/${set}.xml`;
}

export function mainReports(names = all) {
  return [reportPath('app', 'main'), reportPath('app', 'bridge'), ...names.map(name => reportPath(name, 'main'))];
}

export function testReports() {
  return testSets.filter(([name, set]) => existsSync(sourceRoot(name, set))).map(([name, set]) => reportPath(name, set));
}
