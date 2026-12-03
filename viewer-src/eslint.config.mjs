import tseslint from 'typescript-eslint';
import viewer, { RULES } from './lint/eslint-plugin.mjs';

const rules = Object.fromEntries(RULES.map(name => ['viewer/' + name, 'error']));

export default [
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  {
    files: ['**/*.js', '**/*.ts', '**/*.tsx'],
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } }, sourceType: 'module' },
    plugins: { viewer },
    rules,
  },
  {
    files: ['**/*.html'],
    languageOptions: { parser: viewer.htmlParser, sourceType: 'module' },
    plugins: { viewer },
    rules,
  },
];
