import { expect, it } from 'vitest';
import { sendAgent } from './agent/index.js';
import { sendViewer } from './viewer/index.js';
import accepted from '../../../server/app/src/test/contract/viewer.touch.json' with { type: 'json' };
import opened from '../../../server/app/src/test/contract/viewer.open.none.json' with { type: 'json' };
import touch from '../../../server/app/src/test/contract/touch.json' with { type: 'json' };
import sent from '../../../server/app/src/test/contract/touch.no-settle.json' with { type: 'json' };
import missed from '../../../server/app/src/test/contract/touch.at.offscreen.json' with { type: 'json' };
import choose from '../../../server/app/src/test/contract/touch.at.choose.json' with { type: 'json' };
import stale from '../../../server/app/src/test/contract/wait.interactive.json' with { type: 'json' };
import failed from '../../../server/app/src/test/contract/show.error.json' with { type: 'json' };
import previews from '../../../server/app/src/test/contract/previews.json' with { type: 'json' };

function reply({ status, example }: { status: number; example: unknown }) {
  return async () => ({ status, body: example });
}

const point = { x: 10, y: 10 };

it('does not infer rendering from acceptance, validation or delivery', async () => {
  expect(await sendViewer(reply(accepted), 'touch', point)).toMatchObject({ completion: 'accepted', body: { ok: true } });
  expect(await sendViewer(reply(opened), 'open', { file: '/A.kt' })).toMatchObject({ completion: 'validated', body: { ok: false } });
  const delivery = await sendAgent(reply(sent), 'touch', { ...point, noSettle: true });
  expect(delivery.body).toMatchObject({ inputSent: true, settled: false, rendered: null, fresh: null });
  const drawn = await sendAgent(reply(touch), 'touch', point);
  expect(drawn.body).toMatchObject({ inputSent: true, settled: true, rendered: true, fresh: true });
});

it('keeps server verdicts on partial success, missing targets and command errors', async () => {
  for (const response of [missed, choose]) {
    const result = await sendAgent(reply(response), 'touch', { at: 'A.kt:3' });
    expect(result).toEqual({ completion: 'result', status: response.status, body: response.example });
    if (result.completion !== 'result') throw Error('Expected command verdict');
    expect(result.body.inputSent).toBe(false);
  }
  expect((await sendAgent(reply(stale), 'wait', {})).body).toMatchObject({ exitCode: 1, rendered: true, fresh: false });
  expect((await sendAgent(reply(failed), 'show', { target: 'A' })).body).toMatchObject({ exitCode: 1, outcome: 'Failed' });
  expect((await sendAgent(reply(previews), 'previews', { file: '/A.kt' })).body).not.toHaveProperty('ok');
});

it('does not label a rejected viewer request as accepted or accept incomplete verdicts', async () => {
  const error = { status: 400, example: { ok: false, error: 'input' } };
  expect(await sendViewer(reply(error), 'touch', point)).toMatchObject({ completion: 'failed', status: 400, body: error.example });
  await expect(sendAgent(reply(accepted), 'touch', point)).rejects.toThrow(TypeError);
  await expect(sendAgent(reply({ status: 200, example: { exitCode: 0 } }), 'touch', point)).rejects.toThrow(TypeError);
  await expect(sendViewer(reply({ status: 200, example: {} }), 'touch', point)).rejects.toThrow(TypeError);
});

it('preserves HTTP failures before dispatch separately from command verdicts', async () => {
  for (const error of [{ status: 401, example: { ok: false, error: 'Authentication required' } },
    { status: 500, example: 'No command response' }]) {
    expect(await sendAgent(reply(error), 'touch', point)).toEqual({
      completion: 'failed', status: error.status, body: error.example,
    });
  }
});
