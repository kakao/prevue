import { useLayoutEffect, useRef } from 'react';
import { useHost } from '../host';
import { useMessages } from '../messages';
import type { ViewerState } from '../state';
import { Alert } from './GalleryParts';

export function StaleBanner({ rows, host }: { rows: ViewerState['stale'] | null; host?: HTMLElement | null }) {
  const { daemonText } = useMessages();
  const { element, place } = useHost(host);
  const shown = useRef<ViewerState['stale']>([]);
  if (rows?.length) shown.current = rows;
  const on = !!rows?.length;
  useLayoutEffect(() => {
    if (!element || !rows) return;
    element.classList.toggle('on', on);
    if (host) document.body.classList.toggle('stale', on);
  }, [element, host, rows, on]);

  const body = (
    <div className="in">
      <div className="rows" id="staleRows">
        {shown.current.map((row, i) => (
          <div className="row" key={i}>
            <span className="stale-ico" aria-hidden="true"><Alert /></span>
            <div className="stale-txt">
              <span className="head">{daemonText(row.head)}</span>
              <span className="why">{row.why.map(daemonText).join(' · ')}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
  return place(body, (ref, children) => <div className="stalebar" id="staleBar" ref={ref}>{children}</div>);
}
