import { useCallback, useState, type DependencyList } from 'react';
import { fit, fontOf, measure } from '../../../shared/ui/fit';
import { foldNames, linesOf } from '../model/cards';

function useMeasured(measureText: (el: HTMLElement) => void, deps: DependencyList) {
  return useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const run = () => { if (el.clientWidth) measureText(el); };
    run();
    const size = new ResizeObserver(run);
    size.observe(el);
    document.fonts?.addEventListener('loadingdone', run);
    return () => { size.disconnect(); document.fonts?.removeEventListener('loadingdone', run); };
  }, deps);
}

export function FileName({ title, file, className, part }: { title: string; file: string; className: string; part?: string }) {
  const [clipped, setClipped] = useState(false);
  const measured = useMeasured(el => setClipped(el.scrollWidth > el.clientWidth), [title]);
  return <span ref={measured} className={className} data-gallery={part} data-tip={clipped || title !== file ? file : undefined}>{title}</span>;
}

export function Names({ names, lines = 1, className, part }: { names: string[]; lines?: number; className: string; part?: string }) {
  const all = names.join(', ');
  const [shownText, setShown] = useState(all);
  const measured = useMeasured(el => {
    const room = el.clientWidth, font = fontOf(el), width = (s: string) => measure(s, font);
    const folded = foldNames(names, lines > 1 ? s => linesOf(s, room, width) <= lines : s => width(s) <= room);
    const more = names.length > 1 ? ` +${names.length - 1}` : '';
    setShown(folded ?? (lines > 1 ? names[0] + more : fit(names[0], room - width(more), font) + more));
  }, [all, lines]);
  return <span ref={measured} className={className} data-gallery={part} data-tip={shownText === all ? undefined : all}>{shownText}</span>;
}
