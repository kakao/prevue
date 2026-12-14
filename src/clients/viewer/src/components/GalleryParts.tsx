import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { foldNames, linesOf } from '../gallery/cards';
import { fit, fontOf, measure } from './fit';

export const Alert = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5l6 10.5H2z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" /><path d="M8 6.5v3M8 11.2v.1" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>;

function useRemeasure(ref: RefObject<HTMLElement | null>, apply: (el: HTMLElement) => void, deps: unknown[]) {
  useLayoutEffect(() => {
    const el = ref.current!;
    const run = () => { if (el.clientWidth) apply(el); };
    run();
    const ro = new ResizeObserver(run);
    ro.observe(el);
    document.fonts?.addEventListener('loadingdone', run);
    return () => { ro.disconnect(); document.fonts?.removeEventListener('loadingdone', run); };
  }, deps);
}

export function FileName({ title, file, className }: { title: string; file: string; className: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [clipped, setClipped] = useState(false);
  useRemeasure(ref, el => setClipped(el.scrollWidth > el.clientWidth), [title]);
  return <span ref={ref} className={className} data-tip={clipped || title !== file ? file : undefined}>{title}</span>;
}

export function Names({ names, lines = 1, className }: { names: string[]; lines?: number; className: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const all = names.join(', ');
  const [shownText, setShown] = useState(all);
  useRemeasure(ref, el => {
    const room = el.clientWidth, font = fontOf(el), width = (s: string) => measure(s, font);
    const folded = foldNames(names, lines > 1 ? s => linesOf(s, room, width) <= lines : s => width(s) <= room);
    const more = names.length > 1 ? ` +${names.length - 1}` : '';
    setShown(folded ?? (lines > 1 ? names[0] + more : fit(names[0], room - width(more), font) + more));
  }, [all, lines]);
  return <span ref={ref} className={className} data-tip={shownText === all ? undefined : all}>{shownText}</span>;
}
