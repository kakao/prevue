import { isBuiltin } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

const root = resolve(import.meta.dirname, '..');

export const projects = {
  'src/clients/sdk': [],
  'src/clients/viewer': ['@prevue/sdk', 'react', 'react-dom', 'zustand'],
  'src/clients/agent': ['@prevue/sdk'],
  'src/launcher': [],
  'src/mcp': ['@prevue/agent', '@prevue/launcher'],
};

export function configuration(folder) {
  const file = join(root, folder, 'tsconfig.json');
  return ts.getParsedCommandLineOfConfigFile(file, {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic(error) { throw new Error(error.messageText); },
  });
}

function modulePath(node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier;
  if (ts.isExternalModuleReference(node)) return node.expression;
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return node.argument.literal;
  if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
    (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) return node.arguments[0];
}

function imports(file) {
  const paths = [];
  function visit(node) {
    const path = modulePath(node);
    if (path && ts.isStringLiteralLike(path)) paths.push(path);
    ts.forEachChild(node, visit);
  }
  visit(file);
  return paths;
}

export function violations(folder, program) {
  const source = join(root, folder, 'src') + sep;
  const allowed = projects[folder];
  const node = folder === 'src/clients/agent' || folder === 'src/launcher' || folder === 'src/mcp';
  const agentSdk = join(root, 'src/clients/sdk/src/agent') + sep;
  const errors = [];
  for (const file of program.getSourceFiles()) {
    if (folder === 'src/clients/viewer' && file.fileName.startsWith(agentSdk)) {
      errors.push(folder + ': agent SDK in viewer dependency graph: ' + relative(root, file.fileName));
    }
    if (!node && file.fileName.endsWith('/@types/node/index.d.ts')) {
      errors.push(folder + ': Node.js types in a browser or shared project');
    }
    if (!file.fileName.startsWith(source)) continue;
    for (const path of imports(file)) {
      const spec = path.text.split(/[?#]/)[0];
      if (spec.startsWith('.') && resolve(dirname(file.fileName), spec).startsWith(source)) continue;
      if (folder === 'src/mcp' && spec === '../../contract/commands.json') continue;
      if (node && isBuiltin(spec)) continue;
      if (spec === '@prevue/sdk' && allowed.includes(spec)) continue;
      if (spec === '@prevue/sdk/viewer' && folder === 'src/clients/viewer') continue;
      if (spec === '@prevue/sdk/agent' && folder === 'src/clients/agent') continue;
      if (allowed.some(name => name !== '@prevue/sdk' && (spec === name || spec.startsWith(name + '/')))) continue;
      const line = file.getLineAndCharacterOfPosition(path.getStart(file)).line + 1;
      errors.push(`${relative(root, file.fileName)}:${line}: forbidden dependency ${path.text}`);
    }
  }
  return errors;
}

if (import.meta.main) {
  for (const folder of Object.keys(projects)) {
    const { fileNames, options } = configuration(folder);
    const errors = violations(folder, ts.createProgram(fileNames, options));
    if (errors.length) {
      console.error(errors.join('\n'));
      process.exitCode = 1;
    }
  }
}
