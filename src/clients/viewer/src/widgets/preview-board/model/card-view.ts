import type { Card } from '../../../entities/session';
import type { Message } from '../../../shared/i18n/messages';

export type CardView =
  | { kind: 'image'; url: string }
  | { kind: 'failed'; reason: Message | null }
  | { kind: 'waiting' };

export function cardView({ ok, imageUrl, rendered, failure }: Pick<Card, 'ok' | 'imageUrl' | 'rendered' | 'failure'>): CardView {
  if (ok && imageUrl) return { kind: 'image', url: imageUrl };
  return rendered ? { kind: 'failed', reason: failure } : { kind: 'waiting' };
}
