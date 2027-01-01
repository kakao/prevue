import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { entries } from '../jar-entries.mts';
import ts from 'typescript';
import type { Finding } from './findings.mts';

const layers: Record<string, string[]> = {
  ':core': [], ':inbound:watcher': [], ':json': [],
  ':inbound:http': [':core', ':json'], ':outbound': [':core', ':json'],
  ':app': [':core', ':inbound:http', ':inbound:watcher', ':outbound', ':json'],
};
export type Graph = Record<string, { compileClasspath: string[]; runtimeClasspath: string[] }>;

export function graphErrors(graph: Graph) {
  const found: Finding[] = [];
  for (const name of new Set([...Object.keys(graph), ...Object.keys(layers)])) {
    const path = 'src/server' + name.replaceAll(':', '/') + '/build.gradle.kts';
    const fail = (advice: string) => found.push({path, line: 1, rule: 'layer/gradle', advice});
    if (!Object.hasOwn(graph, name) || !Object.hasOwn(layers, name)) {
      fail('서버 모듈과 의존 규칙이 일치하지 않는다');
      continue;
    }
    for (const scope of ['compileClasspath', 'runtimeClasspath'] as const) {
      const expected = name === ':inbound:http' && scope === 'compileClasspath' ? [':core:apiSurface', ':json'] : layers[name];
      const actual = new Set(graph[name][scope]);
      if (!Array.isArray(graph[name][scope]) || actual.size !== expected.length || expected.some(x => !actual.has(x))) {
        fail(`${scope} 기대 [${expected.join(', ')}], 실제 [${[...actual].sort().join(', ')}]`);
      }
    }
  }
  return found;
}

export function surfaceErrors(entries: string[]) {
  const classes = entries.filter(name => name.endsWith('.class'));
  if (!classes.length) return ['Core 공개 JAR에 클래스가 없다'];
  return classes.filter(name => !/^prevue\/(?:application\/service|domain\/model|common)\//.test(name))
    .map(name => 'Core 공개 범위 밖의 클래스 ' + name);
}

export async function serverViolations(file: string): Promise<Finding[]> {
  const { graph, surface } = JSON.parse(readFileSync(file, 'utf8'));
  const names = [...(await entries(surface)).keys()];
  return [...graphErrors(graph), ...surfaceErrors(names).map(advice =>
    ({path: 'src/server/core/build.gradle.kts', line: 1, rule: 'layer/api-surface', advice}))];
}

const agent = 'src/clients/agent';
const { configuration, violations } = await import(join(import.meta.dirname, '../check-dependencies.mjs')) as {
  configuration(folder: string): ts.ParsedCommandLine;
  violations(folder: string, program: ts.Program): string[];
};

export function agentViolations(program?: ts.Program): Finding[] {
  const {fileNames, options} = configuration(agent);
  const files = program ?? ts.createProgram(fileNames, options);
  const found: Finding[] = [];
  for (const error of files.getSyntacticDiagnostics()) {
    const path = error.file ? relative(process.cwd(), error.file.fileName) : agent;
    const line = error.file ? error.file.getLineAndCharacterOfPosition(error.start ?? 0).line + 1 : 1;
    found.push({path, line, rule: 'layer/agent', advice: ts.flattenDiagnosticMessageText(error.messageText, '\n')});
  }
  for (const issue of violations(agent, files)) {
    const [, path, line, advice] = /^(.*):(\d+): (.*)$/.exec(issue) ?? ['', agent, '1', issue];
    found.push({path, line: Number(line), rule: 'layer/agent', advice});
  }
  return found;
}
