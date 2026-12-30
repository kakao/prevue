import { post } from '../runtime/api';
import { flash } from '../runtime/capsule';

export const revealProject = () => { post('/viewer/reveal'); };

export function copyText(text: string, notice: string) {
  navigator.clipboard.writeText(text).then(() => flash(notice), () => flash(text));
}
