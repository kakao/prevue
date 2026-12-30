import type { DeviceInsets, SystemUi, SystemUiChoice } from '../../../entities/session';
import { useMessages } from '../../../shared/i18n/context';
import type { SceneDock } from '../model/dock';
import { DeviceMenu, DevicePosture, SizeSliders } from './DeviceDock';
import styles from './DeviceDock.module.css';
import { SystemUiControl } from './SystemUiControl';

type PanelProps = { shown?: boolean; dock?: SceneDock; systemUi?: SystemUi | null; deviceInsets?: DeviceInsets | null; onSystemUi?(choice: SystemUiChoice): void };

export function WorkspacePanel({ shown = false, dock, systemUi = null, deviceInsets = null, onSystemUi }: PanelProps) {
  const { phrase } = useMessages();
  return <div className={styles.panel} id="panel" role="toolbar" data-t-aria-label="panel.label" aria-label={phrase('panel.label')} hidden={!shown}>
    {dock && <>
      <DeviceMenu dock={dock} />
      <DevicePosture dock={dock} />
      <SizeSliders dock={dock} />
      <SystemUiControl systemUi={systemUi} deviceInsets={deviceInsets} onPick={onSystemUi} />
    </>}
  </div>;
}
