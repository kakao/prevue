import { useCallback, useState } from 'react';
import '../static/preparation.css';
import { PreviewBoard } from '../src/widgets/preview-board';
import { useMessages } from '../src/shared/i18n/context';
import type { Form as Kind } from '../src/app/preparation/form';
import { land, type Landing } from '../src/app/preparation/landing';
import { motionMs, swapImage } from '../src/app/runtime/motion';
import { mountScene } from '../src/app/preparation/scene';
import type { Card } from '../src/entities/session';
import { pearlBoard } from './pearl';

export type Phase = 'project' | 'environment' | 'render' | 'drawn';
export type Form = Kind | 'flat';
export type SceneArgs = { phase?: Phase; form?: Form; failure?: string; file?: string; tempo?: 'slow' | 'demo' | 'fast'; reduced?: boolean; landed?: () => void };

const PICK: Record<Exclude<Form, 'flat'>, [number, number]> = { phone: [0, 0], component: [5, 0], tablet: [11, 0], landscape: [13, 0] };
const TEMPO = { slow: [0, 8000, 18000, 30000], demo: [0, 900, 2400, 4600], fast: [0, 250, 550, 1100] };
const STEPS: Phase[] = ['project', 'environment', 'render', 'drawn'];

const cardOf = (form: Form): Card | null => form === 'flat' ? null : pearlBoard.groups[PICK[form][0]].cards[PICK[form][1]];

export function SceneStory({ phase = 'environment', form = 'phone', failure, file, tempo, reduced, landed }: SceneArgs) {
  const messages = useMessages();
  const attach = useCallback((parent: HTMLDivElement | null) => {
    if (!parent) return;
    let landing: Landing | undefined;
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
      shown.image.decode().then(() => {
        if (scene !== shown) return;
        const fast = tempo === 'fast', still = reduced ?? shown.reduced.matches;
        const ms = shown.reveal(fast, still);
        const stage = landed && parent.parentElement?.querySelector<HTMLElement>(`[data-part=card][data-i="${card.index}"] [data-part=stage]`);
        if (!stage) return;
        timers.push(window.setTimeout(() => {
          if (scene !== shown) return;
          landing = land(shown, stage, { fast, reduced: still });
          landing.finished.then(() => {
            if (scene !== shown) return;
            shown.destroy(); scene = null; landed();
          });
        }, ms + (fast || still ? 0 : motionMs('--duration-medium1'))));
      }, () => {});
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
      landing?.cancel();
      scene?.destroy(); scene = null;
    };
  }, [messages, phase, form, failure, file, tempo, reduced, landed]);
  return <div ref={attach} />;
}

export function LandingStory({ tempo, form = 'phone', reduced }: SceneArgs) {
  return <Replay key={JSON.stringify([tempo, form, reduced])} tempo={tempo} form={form} reduced={reduced} />;
}

function Replay({ tempo, form, reduced }: SceneArgs) {
  const [run, setRun] = useState(0);
  const [done, setDone] = useState(false);
  const landed = useCallback(() => setDone(true), []);
  return <>
    <PreviewBoard swapImage={swapImage} board={pearlBoard} screen="board" />
    <SceneStory key={run} tempo={tempo} form={form} reduced={reduced} file={pearlBoard.file} landed={landed} />
    {done && <button className="story-replay" onClick={() => { setDone(false); setRun(n => n + 1); }}>Replay</button>}
  </>;
}
