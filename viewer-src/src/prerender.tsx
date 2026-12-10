import { renderToStaticMarkup } from 'react-dom/server';
import { MessagesContext } from './messages';
import { WorkspacePanel, WorkspaceStage, zoomHost } from './components/WorkspaceShell';

const blank = { phrase: () => '', daemonText: () => '' };
const html = (node: React.ReactNode) => renderToStaticMarkup(<MessagesContext.Provider value={blank}>{node}</MessagesContext.Provider>);

export const prerendered = () => ({ stage: html(<WorkspaceStage />), panel: html(<WorkspacePanel />), zoom: html(zoomHost(undefined, undefined, true)) });
