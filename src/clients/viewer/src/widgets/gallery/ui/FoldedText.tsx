import { useCallback, useState, type ComponentProps, type DependencyList } from 'react';
import { fit, fontOf, measure } from '../../../shared/ui/fit';
import { foldNames, linesOf } from '../model/cards';

type Text = Omit<ComponentProps<'span'>, 'ref' | 'children'>;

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

export function FileName({ title, file, ...text }: Text & { title: string; file: string }) {
  const [clipped, setClipped] = useState(false);
  const measured = useMeasured(el => setClipped(el.scrollWidth > el.clientWidth), [title]);
  return <span {...text} ref={measured} data-tip={clipped || title !== file ? file : undefined}>{title}</span>;
}

export function Names({ names, lines = 1, ...text }: Text & { names: string[]; lines?: number }) {
  const all = names.join(', ');
  const [shownText, setShown] = useState(all);
  const measured = useMeasured(el => {
    const room = el.clientWidth, font = fontOf(el), width = (s: string) => measure(s, font);
    const folded = foldNames(names, lines > 1 ? s => linesOf(s, room, width) <= lines : s => width(s) <= room);
    const more = names.length > 1 ? ` +${names.length - 1}` : '';
    setShown(folded ?? (lines > 1 ? names[0] + more : fit(names[0], room - width(more), font) + more));
  }, [all, lines]);
  return <span {...text} ref={measured} data-tip={shownText === all ? undefined : all}>{shownText}</span>;
}
