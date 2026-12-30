import { memo, useSyncExternalStore } from 'react';
import { useMessages } from '../../../shared/i18n/messages';
import type { Opener, QuickOpenModel } from '../model/quick-open';

export const QuickOpenButton = memo(function QuickOpenButton({ open = false, onToggle }: { open?: boolean; onToggle?(opener: Opener | null): void }) {
  const { phrase } = useMessages();
  return <button className="rail-open" id="railOpen" type="button" aria-haspopup="listbox" aria-expanded={open} aria-controls="qoSheet"
    data-t-data-tip="rail.open.tip" data-tip={phrase('rail.open.tip')} data-t-aria-label="rail.open.label" aria-label={phrase('rail.open.label')}
    onClick={e => onToggle?.(e.detail === 0 ? e.currentTarget : null)}>
    <svg className="rt-ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.25" /><path d="m10.25 10.25 3.25 3.25" /></svg>
    <span className="rail-open-t" data-t="rail.open">{phrase('rail.open')}</span><kbd>⌘K</kbd>
  </button>;
});

export function QuickOpenToggle({ quickOpen }: { quickOpen: QuickOpenModel }) {
  const { open } = useSyncExternalStore(quickOpen.subscribe, quickOpen.getState, quickOpen.getState);
  return <QuickOpenButton open={open} onToggle={quickOpen.toggle} />;
}
