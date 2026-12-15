import { useLayoutEffect } from 'react';
import { useHost } from '../host';
import { useMessages } from '../messages';
import type { ViewerState } from '../state';

export function VacantTab({ screen, vacant, host }: { screen: string | null; vacant: ViewerState['vacant']; host?: HTMLElement }) {
  const { phrase, serverText } = useMessages();
  const { element, place } = useHost(host);
  useLayoutEffect(() => { if (element && screen !== null) element.hidden = screen !== 'vacant'; }, [screen, element]);
  const body = <><p className="vacant-msg" id="vacantMsg">{serverText(vacant)}</p><p className="vacant-hint">{phrase('vacant.hint')}</p></>;
  return place(body, (ref, children) => <section id="vacantView" className="vacant" ref={ref}>{children}</section>);
}
