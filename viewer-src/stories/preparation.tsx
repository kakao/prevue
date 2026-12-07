import { useEffect, useRef } from 'react';
import '../static/preparation.css';
import { useMessages } from '../src/messages';
import type { Form as Kind } from '../src/preparation/form';
import { mountScene } from '../src/preparation/scene';
import type { Card } from '../src/state';
import { pearlBoard } from './pearl';

export type Phase = 'project' | 'environment' | 'render' | 'drawn';
export type Form = Kind | 'flat';
export type SceneArgs = { phase?: Phase; form?: Form; failure?: string; file?: string; tempo?: 'slow' | 'fast' };

const PICK: Record<Exclude<Form, 'flat'>, [number, number]> = { phone: [0, 0], component: [5, 0], tablet: [11, 0], landscape: [13, 0] };
const TEMPO = { slow: [0, 8000, 18000, 30000], fast: [0, 250, 550, 1100] };
const STEPS: Phase[] = ['project', 'environment', 'render', 'drawn'];

const cardOf = (form: Form): Card | null => form === 'flat' ? null : pearlBoard.groups[PICK[form][0]].cards[PICK[form][1]];

export function SceneStory({ phase = 'environment', form = 'phone', failure, file, tempo }: SceneArgs) {
  const messages = useMessages();
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const parent = place.current!;
    const root = document.documentElement, before = root.dataset.theme;
    const surface = parent.closest<HTMLElement>('[data-theme]');
    const follow = () => {
      const theme = surface?.dataset.theme;
      if (theme && theme !== 'system') root.dataset.theme = theme;
      else if (before === undefined) delete root.dataset.theme; else root.dataset.theme = before;
    };
    follow();
    const toolbar = new MutationObserver(follow);
    if (surface) toolbar.observe(surface, { attributes: true, attributeFilter: ['data-theme'] });
    const card = cardOf(form);
    let scene: ReturnType<typeof mountScene> | null = null, gone = false;
    const timers: number[] = [];
    const show = (shown: ReturnType<typeof mountScene>, next: Phase) => {
      if (next === 'project' || next === 'environment') { shown.setPhase(next); return; }
      shown.setPhase('render');
      shown.fit(card ? { width: card.widthDp!, height: card.heightDp!, unit: 'dp' } : { width: 150, height: 48, unit: 'dp' });
      if (next !== 'drawn' || !card?.imageUrl) return;
      shown.image.src = card.imageUrl;
      shown.image.alt = card.title;
      shown.image.decode().then(() => { if (scene === shown) shown.reveal(tempo === 'fast'); }, () => {});
    };
    queueMicrotask(() => {
      if (gone) return;
      const shown = scene = mountScene(messages, { phase: tempo ? 'project' : phase === 'drawn' ? 'render' : phase, file, started: Date.now() - (tempo ? 0 : 12000) }, parent);
      if (tempo) TEMPO[tempo].forEach((ms, i) => timers.push(window.setTimeout(() => show(shown, STEPS[i]), ms)));
      else show(shown, phase);
      if (failure) shown.fail(failure);
    });
    return () => {
      gone = true;
      timers.forEach(clearTimeout);
      toolbar.disconnect();
      scene?.destroy(); scene = null;
      if (before === undefined) delete root.dataset.theme; else root.dataset.theme = before;
    };
  }, [messages, phase, form, failure, file, tempo]);
  return <div ref={place} />;
}
