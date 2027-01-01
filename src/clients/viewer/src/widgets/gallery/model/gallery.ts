import { createStore } from 'zustand/vanilla';
import type { FileListFailure, Listing } from '../../../entities/preview-files';
import { sectionsOf, type CardAnswer, type PreviewFile, type Section } from './cards';
import { createCardRequests } from './requests';

export type Sheet = { path: string; closing: boolean; byKey: boolean };
export type GalleryState = {
  open: boolean;
  over: { tab: string | null; scroll: number } | null;
  sections: Section[] | null;
  ready: boolean;
  failure?: FileListFailure;
  sheet: Sheet | null;
};
export type GalleryModel = ReturnType<typeof createGallery>;

export function createGallery({ loadFiles, askCard }: {
  loadFiles(): Promise<Listing<PreviewFile>>;
  askCard(path: string): Promise<CardAnswer | null>;
}) {
  const cards = createCardRequests(askCard);
  const { getState, setState, getInitialState, subscribe } = createStore<GalleryState>(() => ({ open: false, over: null, sections: null, ready: false, sheet: null }));
  let visible = false, entering = false, loads = 0;

  function setSheet(sheet: Sheet | null) {
    if (sheet !== getState().sheet) setState({ sheet });
    cards.pause(!visible || !!sheet);
  }

  async function load() {
    const n = ++loads;
    const { ready, files, failure } = await loadFiles();
    if (n !== loads) return;
    if (failure) {
      setState({ ready: false, sections: null, failure });
      setSheet(null);
      return;
    }
    const sections = sectionsOf(files);
    cards.update(sections.flatMap(s => s.cards.map(c => c.file)), entering);
    if (ready) entering = false;
    setState({ ready, sections, failure: undefined });
    const { sheet } = getState();
    if (!sheet) return;
    if (files.some(f => f.path === sheet.path)) cards.first(sheet.path);
    else setSheet(null);
  }

  function close() {
    if (getState().open) setState({ open: false });
    setSheet(null);
  }

  return {
    cards,
    getState,
    subscribe,
    visible: () => visible,
    open(tab: string | null, scroll: number) { setState({ open: true, over: { tab, scroll } }); },
    close,
    follow(tab: string | null, screen: string) {
      const { open, over } = getState();
      if (open && (screen === 'focus' || tab !== over?.tab)) close();
    },
    load,
    filesChanged() { if (visible) load(); },
    enter() {
      visible = entering = true;
      setSheet(getState().sheet);
      load();
    },
    leave() {
      visible = false;
      setSheet(null);
    },
    openSheet(path: string, byKey: boolean) {
      setSheet({ path, closing: false, byKey });
      cards.first(path);
    },
    closeSheet() {
      const { sheet } = getState();
      if (!sheet || !visible) return false;
      if (!sheet.closing) setSheet({ ...sheet, closing: true });
      return true;
    },
    reopenSheet() {
      const { sheet } = getState();
      if (sheet?.closing && visible) setSheet({ ...sheet, closing: false });
    },
    sheetClosed: () => setSheet(null),
    reset() {
      loads++;
      entering = false;
      cards.reset();
      cards.pause(!visible);
      setState(getInitialState(), true);
    },
  };
}

export const coversBoard = ({ open, over }: Pick<GalleryState, 'open' | 'over'>, screen: string, tab: string | null) =>
  screen === 'empty' || (open && screen !== 'focus' && tab === over?.tab);
