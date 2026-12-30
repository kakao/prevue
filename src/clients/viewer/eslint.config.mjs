import tseslint from 'typescript-eslint';
import { architecture, uiGlobals } from './lint/architecture.mjs';
import viewer, { RULES } from './lint/eslint-plugin.mjs';

const rules = Object.fromEntries(RULES.map(name => ['viewer/' + name, 'error']));

const scripts = '*.{js,jsx,ts,tsx,mjs,mts,cjs,cts}';
const pure = [`src/**/{model,lib}/**/${scripts}`, 'src/**/{model,lib,*-pure,*.pure}.{js,jsx,ts,tsx,mjs,mts,cjs,cts}'];

export default [
  { plugins: { architecture } },
  {
    files: [`{src,stories}/**/${scripts}`],
    rules: { 'architecture/no-effect': 'error' },
  },
  {
    files: [`{src,static,assets}/**/${scripts}`, '{src,static,assets}/**/*.html'],
    languageOptions: { globals: uiGlobals },
    rules: { 'architecture/direct-network': 'error' },
  },
  {
    files: [`src/**/{ui,components}/**/${scripts}`, 'src/**/ui.{js,jsx,ts,tsx,mjs,mts,cjs,cts}', 'src/**/*.{jsx,tsx}'],
    ignores: pure,
    rules: { 'architecture/ui-network': 'error' },
  },
  {
    files: pure,
    rules: { 'architecture/pure-logic': 'error' },
  },
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  {
    files: [`**/${scripts}`],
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
