import { useSyncExternalStore } from 'react';
import { useMessages } from '../../../shared/i18n/context';
import { Spinner } from '../../../shared/ui/Spinner';
import { useWorkspaceStores } from './stores';
import styles from './WorkspaceLoading.module.css';

export function WorkspaceLoading() {
  const { phrase } = useMessages();
  const { loadingView } = useWorkspaceStores();
  const { on, failed } = useSyncExternalStore(loadingView.subscribe, loadingView.get, loadingView.get);
  return <div className={styles.loading} id="workspaceLoading" role="status" hidden={!on}>
    {on && <>{!failed && <Spinner />}<span id="workspaceLoadingText">{phrase(failed ? 'workspace.loading.failed' : 'workspace.loading')}</span></>}
  </div>;
}
