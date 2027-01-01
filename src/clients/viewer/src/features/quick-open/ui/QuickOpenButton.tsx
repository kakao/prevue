import { memo, useSyncExternalStore } from 'react';
import { useMessages } from '../../../shared/i18n/context';
import { OpenIcon } from '../../../shared/ui/FileIcon';
import type { Opener, QuickOpenModel } from '../model/quick-open';

export const QuickOpenButton = memo(function QuickOpenButton({ open = false, onToggle }: { open?: boolean; onToggle?(opener: Opener | null): void }) {
  const { phrase } = useMessages();
  return <button className="rail-open" id="railOpen" type="button" aria-haspopup="listbox" aria-expanded={open} aria-controls="qoSheet" aria-keyshortcuts="/"
    data-t-data-tip="rail.open.tip" data-tip={phrase('rail.open.tip')} data-t-aria-label="rail.open.label" aria-label={phrase('rail.open.label')}
    onClick={e => onToggle?.(e.detail === 0 ? e.currentTarget : null)}>
    <OpenIcon />
    <span className="rail-open-t" data-t="rail.open">{phrase('rail.open')}</span><kbd>/</kbd>
  </button>;
});

export function QuickOpenToggle({ quickOpen }: { quickOpen: QuickOpenModel }) {
  const { open } = useSyncExternalStore(quickOpen.subscribe, quickOpen.getState, quickOpen.getState);
  return <QuickOpenButton open={open} onToggle={quickOpen.toggle} />;
}
