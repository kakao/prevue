import { useCallback, type ReactNode } from 'react';
import type { Preview } from '@storybook/react-vite';
import '../assets/tokens.css';
import '../static/style.css';
import '../stories/stories.css';
import en from '../assets/strings/en.json';
import ko from '../assets/strings/ko.json';
import { createMessages } from '../src/shared/i18n/messages';
import { MessagesContext } from '../src/shared/i18n/context';
import { TooltipLayer } from '../src/shared/ui/Tooltip';

const messages = { en: createMessages(en), ko: createMessages(ko) };

function attachTheme(node: HTMLDivElement | null, theme: string) {
  if (!node) return;
  const root = node.ownerDocument.documentElement;
  const before = root.dataset.theme;
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  else delete root.dataset.theme;
  return () => {
    if (before === undefined) delete root.dataset.theme;
    else root.dataset.theme = before;
  };
}

function Surface({ theme, language, children }: { theme: string; language: string; children: ReactNode }) {
  const attach = useCallback((node: HTMLDivElement | null) => attachTheme(node, theme), [theme]);
  return <div ref={attach} className="story-surface" lang={language} data-theme={theme}>{children}</div>;
}

const preview: Preview = {
  parameters: { layout: 'fullscreen' },
  globalTypes: {
    theme: { toolbar: { title: 'Theme', items: ['system', 'light', 'dark'] } },
    language: { toolbar: { title: 'Language', items: ['en', 'ko'] } },
  },
  initialGlobals: { theme: 'system', language: 'en' },
  decorators: [(Story, context) => <MessagesContext.Provider key={context.id} value={messages[context.globals.language as 'en' | 'ko'] ?? messages.en}>
    <Surface language={context.globals.language} theme={context.globals.theme}><Story />{!context.parameters.ownTooltips && <TooltipLayer />}</Surface>
  </MessagesContext.Provider>],
};
export default preview;
