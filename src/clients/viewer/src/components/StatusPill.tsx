import { access } from '../runtime/access';
import { useLayoutEffect } from 'react';
import type { Connection } from '../session';
import { useHost } from '../host';
import { useMessages } from '../messages';
import type { ViewerState } from '../state';

export type PillState = 'none' | 'busy' | 'idle' | 'over' | 'error';

export function StatusPill({ state, connection = null, host, bar }: {
  state: ViewerState | null;
  connection?: Connection | null;
  host?: HTMLElement | null;
  bar?: HTMLElement | null;
}) {
  const { phrase, serverText } = useMessages();
  const { element, place } = useHost(host);

  const head = state?.timing.find(p => p.head);
  const over = !!state?.timing.some(p => p.over);
  const failed = !!state && (!!state.error || state.stale.length > 0 || !!state.board?.groups.some(g => g.failed));
  let pill: PillState = !state ? 'none' : state.busy ? 'busy' : failed ? 'error' : over ? 'over' : head ? 'idle' : 'none';
  let text = !state ? '' : state.busy ? serverText(state.boardNote) : failed ? (head ? phrase('status.failed', { time: head.text }) : phrase('status.state.error')) : head ? head.text : '';
  let label = pill === 'none' || pill === 'error' ? text : text ? `${phrase(`status.state.${pill}`)} · ${text}` : phrase(`status.state.${pill}`);
  if (connection === 'restarting') { pill = 'busy'; text = label = phrase('status.restarting'); }
  if (connection === 'lost') { pill = 'error'; text = label = phrase('status.lost.short'); }
  const busy = connection === 'restarting' || (connection !== 'lost' && !!state?.busy);

  useLayoutEffect(() => {
    if (!element || (!state && !connection)) return;
    element.dataset.state = pill;
    element.setAttribute('aria-label', label);
  }, [element, state, connection, pill, label]);
  useLayoutEffect(() => {
    if (!bar || (!state && !connection)) return;
    bar.classList.toggle('busy', busy);
  }, [bar, state, connection, busy]);

  const body = <>
    <span className="st-dot" aria-hidden="true" /><span className="st-text" id="statusText">{text}</span>
    <div className="pop" role="tooltip">
      <div className="note" id="note">{serverText(state?.boardNote ?? null)}</div>
      <div className="who" id="who">{serverText(state?.who ?? null)}</div>
      <div className="settle" id="settle">{serverText(state?.settle ?? null)}</div>
      <div className="timing" id="timing">{state?.timing.flatMap((p, i) => [
        <span key={`k${i}`} className={p.over ? 'over' : undefined}>{serverText(p.label)}</span>,
        <b key={`v${i}`} className={p.over ? 'over' : undefined}>{p.text}</b>,
      ])}</div>
      <div className="where" id="where">{state ? (access ? '127.0.0.1:' + access.port : location.host) : ''}</div>
    </div>
  </>;
  return place(body, (ref, children) => <div className="status" id="status" ref={ref} role="group" tabIndex={0} data-state="none" data-tip-card>{children}</div>);
}
