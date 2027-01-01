import { readFile } from 'node:fs/promises';
import type { Answer } from '@prevue/agent';
import { object } from './tools.ts';

type Data = Record<string, unknown>;
type Content = { type: 'text'; text: string } | { type: 'image'; mimeType: 'image/png'; data: string };
const outputLimit = 60_000;

export function textResult(text: string, isError = false) {
  const content: Content[] = [{ type: 'text', text }];
  return { content, isError };
}

export function refusal(error: string) {
  return textResult(JSON.stringify({ ok: false, error }), true);
}

function concise(data: Data) {
  if (!Array.isArray(data.cards)) return data;
  return { ...data, cards: data.cards.map(card => {
    if (!object(card)) return card;
    const { thumb, tree, ...rest } = card;
    return rest;
  }) };
}

function output({ data, text, log }: Answer, brief: boolean) {
  const body = data ? (text ? text + '\n' : '') + JSON.stringify(brief ? concise(data) : data) : text.trim() || log.trim();
  if (body.length <= outputLimit) return body;
  let length = 0;
  let end = 0;
  for (const point of body) {
    if (++length <= outputLimit) end += point.length;
  }
  if (length <= outputLimit) return body;
  return body.slice(0, end) + '\n[truncated: ' + (length - outputLimit) + ' more characters]';
}

async function attach(content: Content[], data: Data, path: string, scale: boolean, signal?: AbortSignal) {
  const bytes = await readFile(path, { signal }).catch(() => null);
  signal?.throwIfAborted();
  if (!bytes || bytes.length < 4 || bytes.readUInt32BE() !== 0x89504e47) {
    content.push({ type: 'text', text: 'image not readable: ' + path });
    return;
  }
  if (scale && path !== data.image && bytes.length >= 24 && typeof data.width === 'number' &&
      Number.isInteger(data.width) && Number.isInteger(data.height) && bytes.readUInt32BE(16) < data.width) {
    content.push({ type: 'text', text: 'Inline image: ' + bytes.readUInt32BE(16) + '×' + bytes.readUInt32BE(20) +
      ', scaled from the ' + data.width + '×' + data.height + ' PNG. To touch a point read from it, pass its x · y with thumb.' });
  }
  content.push({ type: 'image', data: bytes.toString('base64'), mimeType: 'image/png' });
}

export async function resultOf(pictures: string, answer: Answer, detail: boolean, signal?: AbortSignal) {
  const limit = pictures === 'board' ? 2 : pictures === 'changed' ? 1 : 0;
  const { data, code, text, log } = answer;
  const result = textResult(output(answer, limit > 0 && !detail));
  const { content } = result;
  if (code && !data) content.push({ type: 'text', text: 'exit ' + code });
  if (code && (data || text.trim()) && log.trim()) {
    content.push({ type: 'text', text: 'stderr (end):\n' + Array.from(log.trim()).slice(-4000).join('') });
  }
  if (!data || data.outcome === 'CompileFailed') return result;
  if (limit && Array.isArray(data.cards)) {
    const found = data.cards.flatMap((card, at) => {
      if (!object(card) || (pictures === 'changed' && card.changed !== true)) return [];
      const path = card.thumb || card.image;
      return typeof path === 'string' && path ? [{ index: card.index ?? at, path }] : [];
    });
    if (found.length > limit) {
      const indices = found.map(card => card.index);
      content.push({ type: 'text', text: 'Inline image: card ' + indices.slice(0, limit).join(', ') +
        '. Not inline: card ' + indices.slice(limit).join(', ') + ' — call card with that index to see one.' });
    }
    for (const card of found.slice(0, limit)) await attach(content, data, card.path, false, signal);
  } else {
    const alone = object(data.preview) && !Array.isArray(data.cards);
    const path = data.thumb || data.image;
    if (typeof path === 'string' && (pictures === 'live' || pictures === 'single' || (pictures === 'board' && alone))) {
      await attach(content, data, path, pictures === 'live' || alone, signal);
    }
  }
  return result;
}
