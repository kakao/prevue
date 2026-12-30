import type { ReactNode } from 'react';
import type { Card } from '../../../entities/session';
import { useMessages } from '../../../shared/i18n/context';
import { specKey } from '../model/specs';
import css from './PreviewCard.module.css';

const glyph = (d: ReactNode) => <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round">{d}</svg>;
const PHONE = <><rect x="3.25" y="1.25" width="5.5" height="9.5" rx="1.2" /><path d="M5.25 9h1.5" /></>;
const GLYPH: Record<string, ReactNode> = {
  portrait: glyph(PHONE),
  landscape: glyph(<rect x="1.25" y="3" width="9.5" height="6" rx="1.2" />),
  device: glyph(PHONE),
  dark: glyph(<path d="M9.9 7.6A4.25 4.25 0 0 1 4.4 2.1a4.25 4.25 0 1 0 5.5 5.5Z" />),
  font: <span className={css.letters}>Aa</span>,
  locale: glyph(<><circle cx="6" cy="6" r="4.75" /><path d="M1.25 6h9.5M6 1.25c1.4 1.4 2 3 2 4.75s-.6 3.35-2 4.75M6 1.25C4.6 2.65 4 4.25 4 6s.6 3.35 2 4.75" /></>),
  api: glyph(<path d="M3.5 2.5 1.25 6 3.5 9.5M8.5 2.5 10.75 6 8.5 9.5" />),
  systemUi: glyph(<><rect x="3.25" y="1.25" width="5.5" height="9.5" rx="1.2" /><path d="M3.5 3.25h5" /></>),
};

export function Specs({ specs, dim }: { specs: Card['specs']; dim?: string | null }) {
  const { serverText } = useMessages();
  return <>{specs.map((spec, i) => {
    const text = serverText(spec.text);
    const [width, height] = spec.kind === 'size' ? text.split('×').map(Number) : [];
    const kind = spec.kind === 'size' ? (width > height ? 'landscape' : 'portrait') : spec.kind;
    return <span className={css.spec} data-dim={(dim && specKey(spec) === dim) || undefined} key={i}>
      {GLYPH[kind] ?? null}<span>{text}{spec.kind === 'size' && <span className={css.unit}>dp</span>}</span>
    </span>;
  })}</>;
}
