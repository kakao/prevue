import { renderToStaticMarkup } from 'react-dom/server';
import { MessagesContext } from '../shared/i18n/context';
import { ViewerShell } from '../pages/viewer';
import { PreparationMark, PreparationProgress, PreparationScene } from '../pages/preparation';

const blank = { phrase: () => '', serverText: () => '' };
const html = (node: React.ReactNode) => renderToStaticMarkup(<MessagesContext.Provider value={blank}>{node}</MessagesContext.Provider>);

export const prerendered = () => ({
  viewer: html(<ViewerShell />),
  prepHtml: html(<><div className="prep-stage"><PreparationScene /><PreparationProgress /></div><PreparationMark /></>),
});
