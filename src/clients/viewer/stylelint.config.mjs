import path from 'node:path';
import { fileURLToPath } from 'node:url';
import plugins from './lint/stylelint-plugin.mjs';
import { COLOR_FUNCTIONS } from './lint/css-values.mjs';
import { sources } from './lint/files.mjs';

const VALUE_RULES = ['raw-type', 'raw-corner', 'raw-shadow', 'raw-motion', 'raw-space', 'art-token'];

export function stylelintConfig(dir) {
  const localsFrom = sources(dir).filter(file => file.endsWith('.css'));
  return {
    plugins,
    reportNeedlessDisables: true,
    reportDescriptionlessDisables: true,
    rules: {
      'color-no-hex': true,
      'color-named': 'never',
      'function-disallowed-list': COLOR_FUNCTIONS,
      'declaration-property-value-disallowed-list': { '/.*/': ['/var\\(\\s*--(?:gray|blue|red|yellow|green|size)-/'] },
      ...Object.fromEntries(VALUE_RULES.map(name => ['viewer/' + name, [true, { localsFrom }]])),
      'viewer/art-marker': true,
    },
    overrides: [{ files: ['**/*.html'], customSyntax: 'postcss-html' }],
  };
}

export default stylelintConfig(path.dirname(fileURLToPath(import.meta.url)));
