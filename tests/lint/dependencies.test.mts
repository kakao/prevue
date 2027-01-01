import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { agentViolations, graphErrors, surfaceErrors, type Graph } from '../../tools/lint/io_dependencies.mts';

function graph(): Graph {
  const scopes = (...targets: string[]) => ({compileClasspath:[...targets], runtimeClasspath:[...targets]});
  return {
    ':app': scopes(':inbound:http', ':core', ':inbound:watcher', ':outbound', ':json'),
    ':inbound:http': {...scopes(':core', ':json'), compileClasspath:[':core:apiSurface',':json']},
    ':outbound': scopes(':json', ':core'),
    ':core': scopes(), ':json': scopes(), ':inbound:watcher': scopes(),
  };
}

test('HTTP만 제한된 Core API를 컴파일에 사용한다', () => {
  assert.deepEqual(graphErrors(graph()), []);
  for (const [source,target] of [
    [':inbound:http', ':outbound'], [':inbound:watcher', ':outbound'],
    [':core', ':inbound:http'], [':core', ':inbound:watcher'],
    [':inbound:http', 'file:core.jar'], [':app', ':fake'], [':outbound', ':inbound:http'],
  ]) {
    for (const scope of ['compileClasspath','runtimeClasspath'] as const) {
      const data = graph();
      data[source][scope].push(target);
      const errors = graphErrors(data);
      assert.equal(errors.length, 1);
      assert.equal(errors[0].path, 'src/server'+source.replaceAll(':','/')+'/build.gradle.kts');
      assert.ok(errors[0].advice.includes(scope));
    }
  }
  const data = graph();
  data[':inbound:http'].compileClasspath = [':core', ':json'];
  assert.ok(graphErrors(data).length);
});

test('미분류 모듈과 누락된 모듈을 모두 보고한다', () => {
  const data = graph();
  data[':new'] = data[':inbound:watcher'];
  delete data[':inbound:watcher'];
  assert.deepEqual(graphErrors(data).map(f => f.path).sort(), [
    'src/server/inbound/watcher/build.gradle.kts', 'src/server/new/build.gradle.kts',
  ]);
});

test('공개 JAR은 서비스, 모델, 공통만 허용하고 비어 있으면 실패한다', () => {
  const entries = ['prevue/application/service/Tabs.class','prevue/domain/model/Board.class',
    'prevue/common/Clock.class','META-INF/core.kotlin_module'];
  assert.deepEqual(surfaceErrors(entries), []);
  for (const name of ['prevue/application/port/Renderer.class','prevue/domain/policy/Policy.class']) {
    assert.ok(surfaceErrors([...entries,name])[0].includes(name));
  }
  assert.ok(surfaceErrors([]).length);
});

test('에이전트는 MCP를 별칭, 상대 경로, 동적 import로 불러오지 못한다', () => {
  const file = resolve('src/clients/agent/src/temporary.ts');
  const options = {target:ts.ScriptTarget.ESNext, noLib:true, noResolve:true, types:[]};
  const host = ts.createCompilerHost(options);
  const text = [
    'import "@prevue/sdk/agent";',
    'import * as tools from "@prevue/mcp";',
    'async function call() { return import("../../../mcp/src/index.ts"); }',
    'const message = "import @prevue/mcp";',
    'export { call as named } from "@prevue/mcp/tools";',
  ].join('\n');
  host.readFile = path => path === file ? text : undefined;
  const found = agentViolations(ts.createProgram([file], options, host));
  assert.deepEqual(found.map(f => f.line), [2,3,5]);
  assert.ok(found.every(f => f.rule === 'layer/agent'));
});
