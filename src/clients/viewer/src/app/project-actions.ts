import { post } from '../runtime/api';
import { flash } from '../runtime/capsule';

export const revealProject = () => { post('/viewer/reveal'); };

export async function copyText(text: string, notice: string, signal: AbortSignal) {
  let message = notice;
  try { await navigator.clipboard.writeText(text); }
  catch { message = text; }
  if (!signal.aborted) flash(message);
}
