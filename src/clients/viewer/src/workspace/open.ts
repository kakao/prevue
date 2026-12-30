import { closeGallery } from '../gallery/layer';
import type { Messages } from '../messages';
import { post } from '../runtime/api';
import { applyReveal, cancelReveal, reveal } from '../widgets/preview-board';
import { flash } from '../runtime/capsule';
import { store } from '../runtime/store';
import { activeKey, type Message } from '../state';

export type OpenRequest = { file: string; fn?: string };
export type OpenSteps = { revealing?(): void; leaving?(): void; failed?(): void };

export async function openPreview(request: OpenRequest, fn: string | null, { phrase, serverText }: Messages, steps: OpenSteps = {}) {
  const st = store.st;
  reveal(request.file, fn);
  if (request.file === activeKey(st)) {
    closeGallery();
    if (st?.screen === 'focus' && st.focus) { steps.leaving?.(); post('/viewer/exit'); }
    else { steps.revealing?.(); applyReveal(); }
    return;
  }
  steps.leaving?.();
  const r: { ok?: boolean; message?: Message } = await post('/viewer/open', request).then(r => r.json())
    .catch(e => ({ ok: false, message: phrase('open.failed', { why: (e as Error).message }) }));
  if (r.ok) return;
  steps.failed?.();
  cancelReveal();
  flash(serverText(r.message ?? null) || phrase('open.cannot'));
}
