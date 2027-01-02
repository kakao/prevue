import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { resultOf } from './result.ts';

const root = mkdtempSync(join(tmpdir(), 'prevue-images-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

function png(width: number, height: number) {
  const path = join(root, width + '.png');
  const header = Buffer.alloc(24);
  header.writeUInt32BE(0x89504e47);
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);
  writeFileSync(path, header);
  return { path, block: { type: 'image', data: header.toString('base64'), mimeType: 'image/png' } };
}

const thumb = png(120, 200);
const original = png(240, 400);
const card = { thumb: thumb.path, image: original.path, tree: 'layout' };
const cards = [card, { index: 3, changed: true, image: original.path }, { index: 5, changed: true, ...card }];
const success = { text: '', code: 0, log: '' };

it('attaches two board images or one changed card and lists omitted indices before the images', async () => {
  const answer = { ...success, data: { cards } };
  const board = await resultOf('board', answer, false);
  expect(board.content.slice(1)).toEqual([
    { type: 'text', text: expect.stringContaining('card 0, 3. Not inline: card 5') }, thumb.block, original.block,
  ]);
  expect(board.content[0]).toEqual({ type: 'text', text: expect.not.stringMatching(/thumb|tree/) });
  const wait = await resultOf('changed', answer, true);
  expect(wait.content).toEqual([
    { type: 'text', text: JSON.stringify(answer.data) },
    { type: 'text', text: expect.stringContaining('card 3. Not inline: card 5') }, original.block,
  ]);
  expect((await resultOf('changed', { ...success, data: { cards: [card] } }, false)).content).toHaveLength(1);
});

it('explains the scale of previews and touch results and reports unreadable paths', async () => {
  const data = { ...card, width: 240, height: 400, preview: {} };
  for (const kind of ['board', 'live']) {
    expect((await resultOf(kind, { ...success, data }, false)).content.slice(1)).toEqual([
      { type: 'text', text: expect.stringContaining('120×200, scaled from the 240×400') }, thumb.block,
    ]);
  }
  const missing = join(root, 'missing');
  expect((await resultOf('single', { ...success, data: { image: missing } }, false)).content[1])
    .toEqual({ type: 'text', text: 'image not readable: ' + missing });
  expect((await resultOf('live', { ...success, data: { image: original.path } }, false)).content.slice(1)).toEqual([original.block]);
});

it('preserves failed command verdicts without attaching old images or reporting a tool error', async () => {
  const data = { ok: false, exitCode: 1, outcome: 'CompileFailed', cards };
  expect(await resultOf('board', { ...success, code: 1, data }, true)).toEqual({
    isError: false, content: [{ type: 'text', text: JSON.stringify(data) }],
  });
  const answer = { data: null, code: 3, text: '🌏'.repeat(60001), log: 'a' + 'b'.repeat(4000) };
  expect((await resultOf('none', answer, false)).content).toEqual([
    { type: 'text', text: '🌏'.repeat(60000) + '\n[truncated: 1 more characters]' },
    { type: 'text', text: 'exit 3' }, { type: 'text', text: 'stderr (end):\n' + 'b'.repeat(4000) },
  ]);
});

it('matches the brief wait fixture and omits notes when the board fits', async () => {
  const fixture = (name: string) => JSON.parse(readFileSync(
    join(import.meta.dirname, '../../server/app/src/test/contract', name + '.json'), 'utf8')).example;
  const concise = await resultOf('changed', { ...success, data: fixture('wait.detail') }, false);
  expect(concise.content[0]).toEqual({ type: 'text', text: JSON.stringify(fixture('wait')) });
  const board = await resultOf('board', { ...success, data: { cards: cards.slice(0, 2) } }, false);
  expect(board.content.slice(1)).toEqual([thumb.block, original.block]);
  expect((await resultOf('board', { ...success, data: card }, false)).content).toHaveLength(1);
  expect((await resultOf('none', { ...success, data: { ...card, preview: {} } }, false)).content).toHaveLength(1);
});
