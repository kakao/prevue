import type { StorybookConfig } from '@storybook/react-vite';
import { fileURLToPath } from 'node:url';

const runtimeStrings = fileURLToPath(new URL('../src/runtime/strings.ts', import.meta.url));
const storyStrings = fileURLToPath(new URL('../stories/strings.ts', import.meta.url));

const config: StorybookConfig = {
  framework: '@storybook/react-vite',
  // 뷰어에 잇지 않은 시안(prototypes/)도 같은 토큰 · 사전으로 본다.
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
    // prototypes/ 에는 node_modules 가 없다 — React 는 viewer-src 의 한 벌로 푼다.
    resolve: { ...config.resolve, dedupe: ['react', 'react-dom'], alias: [
      ...(Array.isArray(config.resolve?.alias) ? config.resolve.alias : Object.entries(config.resolve?.alias ?? {}).map(([find, replacement]) => ({ find, replacement }))),
    ] },
    // tokens.css 의 Pretendard(plugin/viewer/fonts)는 viewer-src 밖이라 개발 서버가 403 으로 막는다 — 그 폴더를 허용 목록에 더한다.
    server: { ...config.server, fs: { ...config.server?.fs, allow: [...(config.server?.fs?.allow ?? []), fileURLToPath(new URL('../../plugin/viewer/fonts', import.meta.url))] } },
    // light-dark()를 낮추면 루트에서 풀린 값이 자식 테마에도 남는다.
    build: { ...config.build, cssTarget: ['chrome123', 'safari17.5', 'firefox120'] },
  }),
};
export default config;
