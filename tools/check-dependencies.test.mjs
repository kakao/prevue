import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

function check(folder, text) {
  const { options } = configuration(folder);
  const sample = resolve(folder, 'src/sample.ts');
  const host = ts.createCompilerHost(options);
  const read = host.readFile;
  host.readFile = path => path === sample ? text : read(path);
  const program = ts.createProgram([sample], options, host);
  return {
    errors: program.getSemanticDiagnostics(program.getSourceFile(sample)).map(error => error.code),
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
    assert.equal(result.violations.length, 3);
  });
}

test('the SDK has no DOM globals and the viewer can use the SDK and DOM', () => {
  assert.ok(check('src/clients/sdk', 'document.title;').errors.length);
  assert.deepEqual(check('src/clients/viewer', "import * as sdk from '@prevue/sdk'; document.title;"), { errors: [], violations: [] });
});

for (const folder of ['src/clients/agent', 'src/launcher']) {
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
