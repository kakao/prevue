import { useSyncExternalStore } from 'react';
import type { DeviceInsets, SystemUi, SystemUiChoice } from '../../../entities/session';
import { useMessages } from '../../../shared/i18n/context';
import { useWorkspaceStores } from './stores';
import { toolIcon } from './DeviceDock';
import styles from './DeviceDock.module.css';

const BARS = toolIcon(<><rect x="5.5" y="2.5" width="9" height="15" rx="1.8" /><path d="M5.5 5.5h9M8.5 15h3" /></>);
const INSETS = toolIcon(<><rect x="4.5" y="2.5" width="11" height="15" rx="1.8" /><rect x="7" y="5.5" width="6" height="9" strokeDasharray="1.6 1.6" /></>);

function InsetOverlayButton({ waiting }: { waiting: boolean }) {
  const { phrase } = useMessages();
  const { insetOverlayView } = useWorkspaceStores();
  const { on } = useSyncExternalStore(insetOverlayView.subscribe, insetOverlayView.get, insetOverlayView.get);
  const name = phrase('insetOverlay.now', { value: phrase(on ? 'systemUi.on' : 'systemUi.off') });
  return <button type="button" id="insetBtn" className={styles.button} aria-pressed={on} aria-label={name} data-tip={name} disabled={waiting}
    onClick={() => insetOverlayView.set({ on: !on })}>{INSETS}</button>;
}

function SystemBarsButton({ systemUi, waiting, onPick }: { systemUi: SystemUi | null; waiting: boolean; onPick?(choice: SystemUiChoice): void }) {
  const { phrase } = useMessages();
  const shown = !!systemUi?.shown, insets = shown ? systemUi?.bars?.insets : null;
  const tip = [
    phrase('systemUi.now', { value: phrase(shown ? 'systemUi.on' : 'systemUi.off') }),
    insets && phrase('systemUi.tip.device', { status: insets.statusDp, nav: insets.navDp, source: `${insets.source} (${insets.kind})` }),
    phrase('systemUi.tip'),
  ].filter(Boolean).join('\n');
  const flip = () => { if (systemUi) onPick?.(!shown === systemUi.annotated ? 'annotated' : !shown ? 'on' : 'off'); };
  return <button type="button" id="sysUiBtn" className={styles.button} aria-pressed={shown} aria-label={phrase('systemUi.label')} disabled={waiting} data-tip={tip} onClick={flip}>{BARS}</button>;
}

export function SystemUiControl({ systemUi, deviceInsets = null, onPick }: { systemUi: SystemUi | null; deviceInsets?: DeviceInsets | null; onPick?(choice: SystemUiChoice): void }) {
  const { phrase } = useMessages();
  const { loadingView } = useWorkspaceStores();
  const { on: waiting } = useSyncExternalStore(loadingView.subscribe, loadingView.get, loadingView.get);
  return <div role="group" className={styles.system} id="sysUiCtl" aria-label={phrase(deviceInsets ? 'insetOverlay.label' : 'systemUi.label')} hidden={!systemUi && !deviceInsets}>
    {deviceInsets ? <InsetOverlayButton waiting={waiting} /> : <SystemBarsButton systemUi={systemUi} waiting={waiting} onPick={onPick} />}
  </div>;
}
