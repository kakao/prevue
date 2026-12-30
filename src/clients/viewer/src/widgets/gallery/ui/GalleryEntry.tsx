import { memo } from 'react';
import { useMessages } from '../../../shared/i18n/context';
import { AllIcon } from '../../../shared/ui/FileIcon';

export const GalleryEntry = memo(function GalleryEntry({ on = false, count = null, onOpen }: { on?: boolean; count?: number | null; onOpen?(): void }) {
  const { phrase } = useMessages();
  return <button className={on ? 'rail-all on' : 'rail-all'} id="railAll" type="button" aria-current={on ? 'page' : undefined} onClick={() => { if (!on) onOpen?.(); }}>
    <AllIcon />
    <span className="rail-open-t" data-t="rail.all">{phrase('rail.all')}</span>{count != null && <span className="rail-all-n">{count}</span>}
  </button>;
});
