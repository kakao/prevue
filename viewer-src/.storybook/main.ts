import type { StorybookConfig } from '@storybook/react-vite';
import { fileURLToPath } from 'node:url';

const runtimeStrings = fileURLToPath(new URL('../src/runtime/strings.ts', import.meta.url));
const storyStrings = fileURLToPath(new URL('../stories/strings.ts', import.meta.url));

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  stories: ['../stories/**/*.stories.tsx', '../../prototypes/**/*.stories.tsx'],
  core: { disableTelemetry: true },
  staticDirs: [{ from: '../../plugin/viewer/prevue.svg', to: '/prevue.svg' }],
  viteFinal: config => ({
    ...config,
    plugins: [...(config.plugins ?? []), {
      name: 'story-strings', enforce: 'pre',
      async resolveId(source, importer, options) {
        if (!/\/runtime\/strings(\.js)?$/.test(source) || !importer) return null;
        const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
        return resolved?.id === runtimeStrings ? storyStrings : null;
      },
    }],
    resolve: { ...config.resolve, dedupe: ['react', 'react-dom'], alias: [
      ...(Array.isArray(config.resolve?.alias) ? config.resolve.alias : Object.entries(config.resolve?.alias ?? {}).map(([find, replacement]) => ({ find, replacement }))),
    ] },
    server: { ...config.server, fs: { ...config.server?.fs, allow: [...(config.server?.fs?.allow ?? []), fileURLToPath(new URL('../../plugin/viewer/fonts', import.meta.url))] } },
    build: { ...config.build, cssTarget: ['chrome123', 'safari17.5', 'firefox120'] },
  }),
};
export default config;
