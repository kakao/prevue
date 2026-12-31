import type { ViewerInput } from '@prevue/sdk/viewer';
import { post, postBody } from '../runtime/api';
import { applyReveal, cancelReveal, reveal } from '../../widgets/preview-board';
import { flash } from '../runtime/capsule';
import { store } from '../runtime/store';
import { phrase, serverText } from '../runtime/strings';
import { activeKey } from '../../entities/session';

export type OpenRequest = ViewerInput<'open'>;
export type OpenSteps = { closeGallery(): void; revealing?(): void; leaving?(): void; failed?(): void };

export async function openPreview(request: OpenRequest, fn: string | null, steps: OpenSteps) {
  const st = store.st;
  reveal(request.file, fn);
  if (request.file === activeKey(st)) {
    steps.closeGallery();
    if (st?.screen === 'focus' && st.focus) { steps.leaving?.(); post('exit', {}); }
    else { steps.revealing?.(); applyReveal(); }
    return;
  }
  steps.leaving?.();
  const r = await postBody('open', request)
    .catch(e => ({ ok: false, message: phrase('open.failed', { why: (e as Error).message }) }));
  if (r.ok) return;
  steps.failed?.();
  cancelReveal();
  flash(serverText(r.message ?? null) || phrase('open.cannot'));
}
