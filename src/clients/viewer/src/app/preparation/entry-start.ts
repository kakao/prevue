import { query, preparationStatus } from '../runtime/access';
import { phrase } from '../runtime/strings';
import { createScene } from './entry-scene';
import type { Scene } from './scene';

type PreparationRequest = { id: string; phase: string; viewer?: string; error?: string; errorKey?: string; file?: string; started?: number };

const id = query().get('id') ?? '';
let scene: Scene | undefined;
async function poll() {
  try {
    const response = await preparationStatus(`/preparation/${encodeURIComponent(id)}`);
    if (!response.ok) throw Error(phrase('prep.poll.failed'));
    const state: PreparationRequest = await response.json();
    if (state.id !== id) throw Error(phrase('prep.poll.changed'));
    const failed = state.phase === 'failure';
    scene ||= createScene(failed ? { ...state, phase: undefined } : state);
    if (failed && !state.viewer) { scene.fail(state.errorKey ? phrase(state.errorKey) : state.error ?? ''); return; }
    if (!failed) scene.setPhase(state.phase);
    if (state.viewer) {
      const target = new URL(state.viewer);
      if (!failed && target.protocol !== 'file:') target.searchParams.set('phase', state.phase);
      try {
        window.name = JSON.stringify({
          id,
          headline: scene.host.querySelector('#headline')?.textContent || '',
          detail: scene.host.querySelector('#detail')?.textContent || '',
          now: scene.host.querySelector('#now')?.textContent || '',
        });
      } catch {}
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
