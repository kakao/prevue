import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import ts from 'typescript';
import { configuration, projects, violations } from './check-dependencies.mjs';

test('all workspace runtime dependencies follow the import rules', () => {
  const { workspaces } = JSON.parse(readFileSync('package.json'));
  assert.deepEqual(workspaces.toSorted(), Object.keys(projects).toSorted());
  for (const folder of workspaces) {
    const { dependencies = {} } = JSON.parse(readFileSync(join(folder, 'package.json')));
    assert.deepEqual(Object.keys(dependencies).sort(), projects[folder].toSorted(), folder);
  }
});

function check(folder, text, files = {}) {
  const { options } = configuration(folder);
  const sample = resolve(folder, 'src/sample.ts');
  const host = ts.createCompilerHost(options);
  const read = host.readFile;
  host.readFile = path => path === sample ? text : files[path] ?? read(path);
  const program = ts.createProgram([sample], options, host);
  const source = program.getSourceFile(sample);
  return {
    errors: program.getSemanticDiagnostics(source).map(error => error.code),
    violations: violations(folder, program),
  };
}

for (const folder of ['src/clients/viewer', 'src/clients/sdk']) {
  test(folder + ' rejects Node imports even when a type dependency brings Node declarations', () => {
    const imports = `
      import { readFile } from 'node:fs';
      export { join } from 'path';
      import('node:child_process');
      process.cwd();
    `;
    assert.ok(check(folder, imports).errors.includes(2307));
    const result = check(folder, "import type { UserConfig } from 'vite';" + imports);
    assert.deepEqual(result.errors, []);
    for (const name of ['node:fs', 'path', 'node:child_process']) {
      assert.ok(result.violations.some(error => error.endsWith(' ' + name)), name);
    }
    assert.ok(result.violations.some(error => error.includes('Node.js types')));
  });

  test(folder + ' rejects server packages and relative shortcuts', () => {
    const result = check(folder, `
      import '@prevue/agent';
      export * from '@prevue/launcher';
      import '../../agent/src/index.js';
    `);
    for (const dependency of ['@prevue/agent', '@prevue/launcher', '../../agent/src/index.js']) {
      assert.ok(result.violations.some(error => error.endsWith('forbidden dependency ' + dependency)), dependency);
    }
    if (folder === 'src/clients/viewer') {
      assert.ok(result.violations.some(error => error.endsWith('sdk/src/agent/index.ts')));
    }
  });
}

test('the SDK has no DOM globals and the viewer can use the SDK and DOM', () => {
  assert.ok(check('src/clients/sdk', 'document.title;').errors.length);
  assert.deepEqual(check('src/clients/viewer', "import * as sdk from '@prevue/sdk'; document.title;"), { errors: [], violations: [] });
});

for (const folder of ['src/clients/agent', 'src/launcher', 'src/mcp']) {
  test(folder + ' uses Node 24 types and allows Node APIs', () => {
    const pkg = JSON.parse(readFileSync(join(folder, 'package.json')));
    assert.equal(pkg.engines.node, '>=24');
    const { options } = configuration(folder);
    const types = ts.resolveTypeReferenceDirective('node', resolve(folder, 'src/index.ts'), options, ts.sys);
    assert.match(types.resolvedTypeReferenceDirective.packageId.version, /^24\./);
    assert.deepEqual(check(folder, "import { readFile } from 'node:fs'; process.cwd();"), { errors: [], violations: [] });
  });
}

test('Node development version pins agree', () => {
  const pin = readFileSync('.node-version', 'utf8').trim();
  assert.equal(readFileSync('.nvmrc', 'utf8').trim(), pin);
  assert.equal(JSON.parse(readFileSync('package.json')).engines.node, pin);
});

test('namespace re-exports cannot expose server code through the SDK', () => {
  const result = check('src/clients/sdk', "export * as agent from '../../agent/src/index.js';");
  assert.deepEqual(result.errors, []);
  assert.equal(result.violations.length, 1);
  assert.match(result.violations[0], /agent\/src\/index.js/);
});

test('Vitest files belong to the test type check only', t => {
  const root = mkdtempSync(join(tmpdir(), 'prevue-types-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  copyFileSync('tsconfig.base.json', join(root, 'tsconfig.base.json'));
  for (const folder of Object.keys(projects)) {
    const dir = join(root, folder);
    const tests = folder === 'src/clients/viewer' ? 'tsconfig.tools.json' : 'tsconfig.tests.json';
    mkdirSync(join(dir, 'src'), { recursive: true });
    for (const config of ['tsconfig.json', tests]) copyFileSync(join(folder, config), join(dir, config));
    const example = join(dir, 'src/sample.test.ts');
    writeFileSync(example, "import { it } from 'vitest';");
    const inputs = config => ts.getParsedCommandLineOfConfigFile(join(dir, config), {}, ts.sys).fileNames;
    assert.ok(!inputs('tsconfig.json').includes(example), folder);
    assert.ok(inputs(tests).includes(example), folder);
  }
});

for (const client of ['agent', 'viewer']) {
  test(client + ' checks shared touch input and preserves its own completion type', () => {
    const agent = client === 'agent';
    const send = agent ? 'sendAgent' : 'sendViewer';
    const folder = 'src/clients/' + client;
    const imports = `
      import type { TouchInput } from '@prevue/sdk';
      import { ${send} } from '@prevue/sdk/${client}';
      declare const transport: Parameters<typeof ${send}>[0];
    `;
    const good = check(folder, imports + `
      ${agent ? `
        import { validateAgentInput, type AgentInput } from '@prevue/sdk/agent';
        const stop: AgentInput<'stop'> = { all: false, mine: false };
        const focus: AgentInput<'focus'> = { index: 1, on: true, off: false };
        validateAgentInput('stop', stop);
      ` : ''}
      const point: TouchInput = { x: 1, y: 2, action: "press" };
      const reply = await ${send}(transport, "touch", point);
      if (reply.completion === "${agent ? 'result' : 'accepted'}") {
        ${agent ? 'const sent: boolean | null | undefined = reply.body.inputSent;' : 'const ok: boolean = reply.body.ok;'}
      }
    `);
    assert.deepEqual(good, { errors: [], violations: [] });
    const invalid = [
      `${send}(transport, "touch", { x: "1", y: 2 });`,
      `${send}(transport, "touch", { x: 1, y: 2, action: "hover" });`,
      `${send}(transport, "touch", { x: 1 });`,
      `${send}(transport, "touch", { x: null, y: 2 });`,
      `${send}(transport, "touch", { x: 1, y: 2, type: "tap" });`,
      `const completion: "${agent ? 'accepted' : 'result'}" = reply.completion;`,
      ...agent ? [
        'sendAgent(transport, "focus", { index: 1, on: false, off: false });',
        'sendAgent(transport, "start", { classpath: "/app" });',
        'sendAgent(transport, "touch", { at: "A.kt:1", x: 1, y: 2 });',
        'sendAgent(transport, "touch", { at: "A.kt:1", thumb: true });',
      ] : [
        'sendViewer(transport, "show", { target: "A" });',
        'sendViewer(transport, "resize", { size: "original", device: "Duo" });',
        'if (reply.completion === "accepted") reply.body.settled;',
      ],
    ];
    const cases = invalid.map(line => '// @ts-expect-error\n' + line).join('\n');
    assert.deepEqual(check(folder, imports + `
      const reply = await ${send}(transport, "touch", { x: 1, y: 2 });
      ${cases}
    `), { errors: [], violations: [] });
  });
}

test('viewer cannot reference agent capabilities directly or through re-exports', () => {
  const result = check('src/clients/viewer', "export * as agent from '@prevue/sdk/agent';");
  assert.deepEqual(result.errors, []);
  assert.ok(result.violations.some(error => error.endsWith(' @prevue/sdk/agent')));
  const indirect = check('src/clients/viewer', "import * as sdk from '@prevue/sdk';", {
    [resolve('src/clients/sdk/src/index.ts')]: "export * from './agent/index.js';",
  });
  assert.deepEqual(indirect.errors, []);
  assert.ok(indirect.violations.some(error => error.endsWith('sdk/src/agent/index.ts')));
});
