export type ShortcutActions = {
  screen(): string;
  tabCount(): number;
  moveCursor(d: number): void;
  openCursor(): void;
  exitFocus(): void;
  openGallery(): void;
  zoomIn(): void;
  zoomOut(): void;
  zoomFit(): void;
  stepTab(d: number): void;
  jumpTab(n: number): void;
  openQuickOpen(opener: Element | null): void;
  helpOpen(): boolean;
  toggleHelp(on: boolean, byKey?: boolean): void;
};

export type Shortcut = { keys?: string[]; cap: string[]; combo?: boolean; label: string; when?: () => boolean; run?: (e: KeyboardEvent) => void };
export type ShortcutGroup = { group: string; rows: Shortcut[] };

export function shortcutTable(phrase: (key: string) => string, a: ShortcutActions): ShortcutGroup[] {
  return [
    { group: phrase('keys.group.board'), rows: [
      { keys: ['ArrowLeft', 'ArrowRight'], cap: ['←', '→'], label: phrase('keys.card.pick'), when: () => a.screen() === 'board',
        run: e => a.moveCursor(e.key === 'ArrowLeft' ? -1 : 1) },
      { keys: ['Enter', 'i'], cap: ['↩', 'I'], label: phrase('keys.card.open'), when: () => a.screen() === 'board', run: () => a.openCursor() },
      { keys: ['Escape'], cap: ['esc'], label: phrase('keys.board.gallery'), when: () => a.screen() === 'board', run: () => a.openGallery() },
    ] },
    { group: phrase('keys.group.single'), rows: [
      { keys: ['Escape', 'i'], cap: ['esc', 'I'], label: phrase('keys.single.back'), when: () => a.screen() === 'focus', run: () => a.exitFocus() },
      { keys: ['+', '-'], cap: ['+', '−'], label: phrase('keys.single.zoom'), when: () => a.screen() === 'focus',
        run: e => (keyOf(e) === '+' ? a.zoomIn : a.zoomOut)() },
      { keys: ['0'], cap: ['0'], label: phrase('keys.single.fit'), when: () => a.screen() === 'focus', run: () => a.zoomFit() },
      { cap: [phrase('keys.cap.twoFingers'), phrase('keys.cap.scroll')], label: phrase('keys.single.scroll') },
      { cap: ['Space', phrase('keys.cap.drag')], combo: true, label: phrase('keys.single.pan') },
      { cap: ['⌥', phrase('keys.cap.click')], combo: true, label: phrase('keys.single.point') },
    ] },
    { group: phrase('keys.group.tabs'), rows: [
      { keys: ['⇧ArrowLeft', '⇧ArrowRight'], cap: ['⇧←', '⇧→'], label: phrase('keys.tabs.step'), when: () => a.tabCount() > 1,
        run: e => a.stepTab(e.key === 'ArrowLeft' ? -1 : 1) },
      { keys: ['1', '2', '3', '4', '5', '6', '7', '8', '9'], cap: ['1', '…', '9'], label: phrase('keys.tabs.jump'), when: () => a.tabCount() > 1,
        run: e => a.jumpTab(Number(keyOf(e))) },
      { cap: ['×'], label: phrase('keys.tabs.close') },
    ] },
    { group: phrase('keys.group.anywhere'), rows: [
      { keys: ['/'], cap: ['/', '⌘K'], label: phrase('keys.any.open'), when: () => a.screen() !== 'offline', run: () => a.openQuickOpen(document.activeElement) },
      { cap: [phrase('keys.cap.click')], label: phrase('keys.any.point') },
      { keys: ['?'], cap: ['?'], label: phrase('keys.any.help'), when: () => true, run: () => a.toggleHelp(!a.helpOpen(), true) },
    ] },
  ];
}

function typing(t: EventTarget | null) {
  return t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
}

export function keyOf(e: KeyboardEvent) {
  if (e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return '⇧' + e.key;
  if (/^Digit[1-9]$/.test(e.code) && !e.shiftKey) return e.code.slice(5);
  // 외부: 한글 입력 중에는 I 키의 key가 ㅑ여도 code는 KeyI다.
  if (e.code === 'KeyI') return 'i';
  if (e.code === 'Slash' && e.shiftKey) return '?';
  if (e.code === 'Equal') return '+';
  if (e.code === 'Minus') return '-';
  if (e.code === 'Digit0') return '0';
  return e.key;
}

export type EscapeLayers = { chooserOpen(): boolean; cancelChoice(): void; closeZoomMenu(): boolean; closeDeviceMenu(): boolean; closeDirPop(): boolean; closeRailDrawer(): boolean; closeCard(): boolean; closeSheet(): boolean; sheetOpen(): boolean; openSheetFile(): void };

export function installShortcuts(table: ShortcutGroup[], a: ShortcutActions, layers: EscapeLayers) {
  const keydown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.code === 'KeyK' && a.screen() !== 'offline') { e.preventDefault(); if (!layers.sheetOpen() && !a.helpOpen()) a.openQuickOpen(document.activeElement); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
    const key = keyOf(e);
    // 외부: 버튼을 클릭한 뒤에도 포커스가 남을 수 있어 :focus-visible로 키보드 포커스를 구분한다.
    const btn = key === 'Enter' && e.target instanceof Element && e.target.closest('button, [role=button]');
    if (btn && btn.matches(':focus-visible')) return;
    if (key === 'Escape' && a.helpOpen()) { e.preventDefault(); a.toggleHelp(false); return; }
    if (key === 'Escape' && layers.chooserOpen()) { e.preventDefault(); layers.cancelChoice(); return; }
    if (key === 'Escape' && layers.closeZoomMenu()) { e.preventDefault(); return; }
    if (key === 'Escape' && layers.closeDeviceMenu()) { e.preventDefault(); return; }
    if (key === 'Escape' && layers.closeDirPop()) { e.preventDefault(); return; }
    if (key === 'Escape' && layers.closeRailDrawer()) { e.preventDefault(); return; }
    if (key === 'Escape' && layers.closeCard()) { e.preventDefault(); return; }
    if (key === 'Escape' && layers.closeSheet()) { e.preventDefault(); return; }
    if (layers.sheetOpen() && !a.helpOpen()) { if (key === 'Enter') { e.preventDefault(); layers.openSheetFile(); } return; }
    if (a.helpOpen() && key !== '?') return;
    for (const g of table) for (const r of g.rows) {
      if (!r.run || !r.keys!.includes(key) || !r.when!()) continue;
      e.preventDefault();
      r.run(e);
      return;
    }
  };
  addEventListener('keydown', keydown);
  return () => removeEventListener('keydown', keydown);
}
