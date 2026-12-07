import { phrase } from '../runtime/strings';
import { createScene } from './entry-scene';
import type { Scene } from './scene';

type PreparationRequest = { id: string; phase: string; viewer?: string; error?: string; errorKey?: string; file?: string; started?: number };

const id = new URL(location.href).searchParams.get('id') ?? '';
let scene: Scene | undefined;
async function poll() {
  try {
    const response = await fetch(`/preparation/${encodeURIComponent(id)}`);
    if (!response.ok) throw Error(phrase('prep.poll.failed'));
    const state: PreparationRequest = await response.json();
    if (state.id !== id) throw Error(phrase('prep.poll.changed'));
    scene ||= createScene(state.phase === 'failure' ? { ...state, phase: undefined } : state);
    if (state.phase === 'failure') { scene.fail(state.errorKey ? phrase(state.errorKey) : state.error ?? ''); return; }
    scene.setPhase(state.phase);
    if (state.viewer) {
      const target = new URL(state.viewer);
      target.searchParams.set('phase', state.phase);
      location.replace(target.href);
      return;
    }
    setTimeout(poll, 200);
  } catch (error) {
    scene ||= createScene({});
    scene.fail((error as Error).message + ' ' + phrase('prep.retry'));
  }
}
poll();
