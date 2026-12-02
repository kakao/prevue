import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import './picker.css';

export function usePicked(count: number) {
  const [current, setCurrent] = useState(() => {
    const v = parseInt(new URLSearchParams(location.search).get('v') ?? '', 10);
    return v >= 1 && v <= count ? v - 1 : 0;
  });
  return [current, setCurrent] as const;
}

export function Picker({ names, current, onPick, top }: { names: string[]; current: number; onPick: (i: number) => void; top?: boolean }) {
  const nav = useRef<HTMLElement>(null), highlight = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(false);
  const move = () => {
    const item = nav.current?.querySelectorAll<HTMLElement>('.proto-picker-item')[current];
    if (!item || !highlight.current) return;
    highlight.current.style.width = `${item.offsetWidth}px`;
    highlight.current.style.transform = `translateX(${item.offsetLeft}px)`;
  };
  useLayoutEffect(move, [current]);
  useEffect(() => { requestAnimationFrame(() => requestAnimationFrame(() => setReady(true))); addEventListener('resize', move); return () => removeEventListener('resize', move); }, []);
  useEffect(() => {
    const url = new URL(location.href);
    url.searchParams.set('v', String(current + 1));
    history.replaceState(null, '', url);
  }, [current]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable || e.metaKey || e.ctrlKey || e.altKey) return;
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= names.length) onPick(n - 1);
      else if (e.key === 'ArrowRight') onPick((current + 1) % names.length);
      else if (e.key === 'ArrowLeft') onPick((current - 1 + names.length) % names.length);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [current, names.length]);
  return <nav ref={nav} className="proto-picker" aria-label="Prototype variants" data-ready={ready ? '' : undefined} data-position={top ? 'top' : undefined}>
    <span ref={highlight} className="proto-picker-highlight" aria-hidden="true" />
    {names.map((name, i) => <button key={name} type="button" className="proto-picker-item" data-active={i === current ? '' : undefined} aria-current={i === current ? 'true' : undefined} onClick={() => onPick(i)}>{name}</button>)}
  </nav>;
}
