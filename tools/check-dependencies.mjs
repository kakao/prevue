import { isBuiltin } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

const root = resolve(import.meta.dirname, '..');

export const projects = {
  'src/clients/sdk': [],
  'src/clients/viewer': ['@prevue/sdk', 'react', 'react-dom', 'zustand'],
  'src/clients/agent': ['@prevue/sdk'],
  'src/launcher': [],
};

export function configuration(folder) {
  const file = join(root, folder, 'tsconfig.json');
  return ts.getParsedCommandLineOfConfigFile(file, {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic(error) { throw new Error(error.messageText); },
  });
}

export function violations(folder, program) {
  const source = join(root, folder, 'src') + sep;
  const allowed = projects[folder];
  const node = folder === 'src/clients/agent' || folder === 'src/launcher';
  const errors = [];
  for (const file of program.getSourceFiles()) {
    if (!node && file.fileName.endsWith('/@types/node/index.d.ts')) {
      errors.push(folder + ': Node.js types in a browser or shared project');
    }
    if (!file.fileName.startsWith(source)) continue;
    for (const { fileName, pos } of ts.preProcessFile(file.text, true, true).importedFiles) {
      const spec = fileName.split(/[?#]/)[0];
      if (spec.startsWith('.') && resolve(dirname(file.fileName), spec).startsWith(source)) continue;
      if (node && isBuiltin(spec)) continue;
      if (allowed.some(name => spec === name || spec.startsWith(name + '/'))) continue;
      const line = file.getLineAndCharacterOfPosition(pos).line + 1;
      errors.push(`${relative(root, file.fileName)}:${line}: forbidden dependency ${fileName}`);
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
