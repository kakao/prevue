import { memo } from 'react';
import { useMessages } from '../../../shared/i18n/context';

export const GalleryEntry = memo(function GalleryEntry({ on = false, count = null, onOpen }: { on?: boolean; count?: number | null; onOpen?(): void }) {
  const { phrase } = useMessages();
  return <button className={on ? 'rail-all on' : 'rail-all'} id="railAll" type="button" aria-current={on ? 'page' : undefined} onClick={() => { if (!on) onOpen?.(); }}>
    <svg className="rt-ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 2.5h4.5v4.5h-4.5zM9 2.5h4.5v4.5h-4.5zM2.5 9h4.5v4.5h-4.5zM9 9h4.5v4.5h-4.5z" /></svg>
    <span className="rail-open-t" data-t="rail.all">{phrase('rail.all')}</span>{count != null && <span className="rail-all-n">{count}</span>}
  </button>;
});
