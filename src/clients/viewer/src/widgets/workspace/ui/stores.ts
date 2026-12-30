import { createContext, useContext } from 'react';
import { workspaceStores } from '../model/view';

export const WorkspaceStoresContext = createContext(workspaceStores);
export const useWorkspaceStores = () => useContext(WorkspaceStoresContext);
