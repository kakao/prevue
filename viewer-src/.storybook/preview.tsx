import type { Preview } from '@storybook/react-vite';
import { useState, type ReactNode } from 'react';
import '../../plugin/viewer/tokens.css';
import '../static/style.css';
import '../stories/stories.css';
import en from '../../plugin/viewer/strings/en.json';
import ko from '../../plugin/viewer/strings/ko.json';
import { createMessages, MessagesContext } from '../src/messages';
import { TooltipLayer } from '../src/components/Tooltip';

const messages = { en: createMessages(en), ko: createMessages(ko) };

function Surface({ language, theme, children }: { language: string; theme: string; children: ReactNode }) {
  const [surface, setSurface] = useState<HTMLDivElement | null>(null);
  return <div className="story-surface" lang={language} data-theme={theme} ref={setSurface}>{children}<TooltipLayer mount={surface} /></div>;
}

const preview: Preview = {
  parameters: { layout: 'fullscreen' },
  globalTypes: {
    theme: { toolbar: { title: 'Theme', items: ['system', 'light', 'dark'] } },
    language: { toolbar: { title: 'Language', items: ['en', 'ko'] } },
  },
  initialGlobals: { theme: 'system', language: 'en' },
  decorators: [(Story, context) => <MessagesContext.Provider value={messages[context.globals.language as 'en' | 'ko'] ?? messages.en}>
    <Surface language={context.globals.language} theme={context.globals.theme}><Story /></Surface>
  </MessagesContext.Provider>],
};
export default preview;
