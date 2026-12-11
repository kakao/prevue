import { renderToStaticMarkup } from 'react-dom/server';
import { MessagesContext } from './messages';
import { WorkspacePanel, WorkspaceStage, zoomHost } from './components/WorkspaceShell';
import { PreparationProgress } from './preparation/PreparationProgress';
import { PreparationMark, PreparationScene } from './preparation/PreparationScene';

const blank = { phrase: () => '', daemonText: () => '' };
const html = (node: React.ReactNode) => renderToStaticMarkup(<MessagesContext.Provider value={blank}>{node}</MessagesContext.Provider>);

export const prerendered = () => ({
  stage: html(<WorkspaceStage />),
  panel: html(<WorkspacePanel />),
  zoom: html(zoomHost(undefined, undefined, true)),
  prepHtml: html(<><div className="prep-stage"><PreparationScene /><PreparationProgress /></div><PreparationMark /></>),
});
