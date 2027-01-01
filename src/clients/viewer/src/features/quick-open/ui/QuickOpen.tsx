import { useCallback, useSyncExternalStore, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import type { QuickOpenModel } from '../model/quick-open';
import { FileSearch } from './FileSearch';
import styles from './QuickOpen.module.css';

export function QuickOpenPalette({ open = true, children, sheet, onCurtain }: { open?: boolean; children?: ReactNode; sheet?: Ref<HTMLDivElement>; onCurtain?(): void }) {
  return <>
    <div className={styles.curtain} id="qoCurtain" hidden={!open} onClick={onCurtain} />
    <div className={styles.sheet} id="qoSheet" hidden={!open} ref={sheet}>{children}</div>
  </>;
}

const inside = (element: Element) => !!element.closest('#qoSheet, #qoCurtain, [aria-controls="qoSheet"]');

export function QuickOpen({ quickOpen }: { quickOpen: QuickOpenModel }) {
  const { source } = quickOpen;
  const { files, ready, failure } = useSyncExternalStore(source.subscribe, source.getState, source.getState);
  const { open, asked, recent } = useSyncExternalStore(quickOpen.subscribe, quickOpen.getState, quickOpen.getState);
  const escape = useCallback(() => quickOpen.close(true), [quickOpen]);
  const leave = useCallback((to: Element | null) => { if (to && !inside(to)) quickOpen.close(); }, [quickOpen]);
  const watchOutside = useCallback((sheet: HTMLDivElement | null) => {
    if (!sheet || !open) return;
    const outside = (e: PointerEvent) => { if (e.target instanceof Element && !inside(e.target)) quickOpen.close(); };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [quickOpen, open]);
  return createPortal(<QuickOpenPalette open={open} sheet={watchOutside} onCurtain={escape}>
    {open && <FileSearch files={files} ready={ready} failure={failure} recent={recent} asked={asked} onPick={quickOpen.pick} onEscape={escape} onLeave={leave} />}
  </QuickOpenPalette>, document.body);
}
