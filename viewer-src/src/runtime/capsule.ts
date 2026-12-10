export type ToastKind = 'once' | 'error' | 'flash' | 'summary';
export type ToastItem = { id: string; kind: ToastKind; text: string };
export type CapsuleContent = {
  error: string;
  log: string;
  once: { key: string; text: string } | null;
  toasts: ToastItem[];
};

let errorText = '';
let dismissedError = '';
let summary = '';
let onceItem: { key: string; text: string } | null = null;
let flashes: Array<{ id: string; text: string; timer: ReturnType<typeof setTimeout> }> = [];
let flashSeq = 0;

const MAX_FLASHES = 5;
const FLASH_MS = 2500;

let content: CapsuleContent = { error: '', log: '', once: null, toasts: [] };
const listeners = new Set<() => void>();

function buildToasts(): ToastItem[] {
  const list: ToastItem[] = [];
  if (onceItem) list.push({ id: 'once', kind: 'once', text: onceItem.text });
  if (errorText.trim() && errorText !== dismissedError) list.push({ id: 'error', kind: 'error', text: errorText });
  if (summary.trim()) list.push({ id: 'summary', kind: 'summary', text: summary });
  for (const f of flashes) list.push({ id: f.id, kind: 'flash', text: f.text });
  return list;
}

function emit() {
  const latestFlash = flashes.length ? flashes[flashes.length - 1].text : summary;
  content = {
    error: errorText !== dismissedError ? errorText : '',
    log: latestFlash,
    once: onceItem,
    toasts: buildToasts(),
  };
  for (const listener of listeners) listener();
}

export const capsuleContent = () => content;

export function subscribeCapsule(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const dismissed = new Set<string>();
const seen = (key: string) => {
  if (dismissed.has(key)) return true;
  try {
    if (localStorage.getItem(key)) {
      dismissed.add(key);
      return true;
    }
  } catch {}
  return false;
};

export function showOnce(key: string, text: () => string) {
  if (seen(key)) return;
  const t = text();
  if (onceItem && onceItem.key === key && onceItem.text === t) return;
  onceItem = { key, text: t };
  emit();
}

export function hideOnce(key: string) {
  if (!onceItem || onceItem.key !== key) return;
  onceItem = null;
  emit();
}

export function dismissOnce() {
  if (!onceItem) return;
  dismissed.add(onceItem.key);
  try { localStorage.setItem(onceItem.key, '1'); } catch {}
  onceItem = null;
  emit();
}

export function setStatus(msg: string, kind?: 'error') {
  const next = kind === 'error' ? msg : '';
  if (next === errorText) return;
  errorText = next;
  if (!next) dismissedError = '';
  else if (next !== dismissedError) dismissedError = '';
  emit();
}

export function flash(msg: string) {
  const id = `flash-${++flashSeq}`;
  const timer = setTimeout(() => dismissToast(id), FLASH_MS);
  flashes = [...flashes, { id, text: msg, timer }];
  if (flashes.length > MAX_FLASHES) {
    const [dropped, ...rest] = flashes;
    clearTimeout(dropped.timer);
    flashes = rest;
  }
  emit();
}

export function setSummary(t: string) {
  if (summary === t) return;
  summary = t;
  emit();
}

export function dismissToast(id: string) {
  if (id === 'once') {
    dismissOnce();
    return;
  }
  if (id === 'error') {
    if (!errorText || dismissedError === errorText) return;
    dismissedError = errorText;
    emit();
    return;
  }
  if (id === 'summary') {
    if (!summary) return;
    summary = '';
    emit();
    return;
  }
  const idx = flashes.findIndex(f => f.id === id);
  if (idx === -1) return;
  clearTimeout(flashes[idx].timer);
  flashes = [...flashes.slice(0, idx), ...flashes.slice(idx + 1)];
  emit();
}

export function renderError(error: string) {
  if (error) setStatus(error, 'error');
  else if (errorText) setStatus('');
}
