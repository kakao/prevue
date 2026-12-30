import { renderToStaticMarkup } from 'react-dom/server';
import { MessagesContext } from './messages';
import { GlobalPanels, ViewerShell } from './app/ViewerShell';
import { PreparationProgress } from './preparation/PreparationProgress';
import { PreparationMark, PreparationScene } from './preparation/PreparationScene';

const blank = { phrase: () => '', serverText: () => '' };
const html = (node: React.ReactNode) => renderToStaticMarkup(<MessagesContext.Provider value={blank}>{node}</MessagesContext.Provider>);

export const prerendered = () => ({
  viewer: html(<ViewerShell />),
  panels: html(<GlobalPanels />),
  prepHtml: html(<><div className="prep-stage"><PreparationScene /><PreparationProgress /></div><PreparationMark /></>),
});
