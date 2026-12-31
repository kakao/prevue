import { signedPath as path } from '../../shared/api/contract-http';

type Credential = { port: number; secret: string };
type Access = Credential & { prep?: Credential; query: string };
export const access = typeof document === 'undefined' ? undefined :
  JSON.parse(document.getElementById('prevue-access')?.textContent || 'null') as Access | null;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const hex = (bytes: Uint8Array) => Array.from(bytes, v => v.toString(16).padStart(2, '0')).join('');
const fromHex = (value: string) => {
  if (!/^[a-f0-9]{64}$/.test(value)) throw Error('Invalid authentication data');
  return Uint8Array.from(value.match(/../g)!, v => parseInt(v, 16));
};
const invalid = () => Error('Could not authenticate Prevue');
type Part = (bytes: Uint8Array<ArrayBuffer>) => Promise<void> | void;

export async function signed(credential: Credential, request: object, signal?: AbortSignal, part?: Part, ready?: () => void) {
  const { port, secret } = credential;
  const key = await crypto.subtle.importKey('raw', fromHex(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  const verify = async (proof: string, prefix: string, data = new Uint8Array()) => {
    const head = encoder.encode(prefix);
    const bytes = new Uint8Array(head.length + data.length);
    bytes.set(head); bytes.set(data, head.length);
    if (!await crypto.subtle.verify('HMAC', key, fromHex(proof), bytes)) throw invalid();
  };
  const send = (headers: Record<string, string>, body: string) => fetch(`http://127.0.0.1:${port}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body,
    signal, redirect: 'error', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
  });
  const nonce = hex(crypto.getRandomValues(new Uint8Array(32)));
  const hello = await send({ 'X-Prevue-Challenge': nonce }, '{}');
  if (!hello.ok || hello.headers.get('Content-Length') !== '129') throw invalid();
  const [challenge, proof] = (await hello.text()).split(':');
  if (!/^[a-f0-9]{64}$/.test(challenge)) throw invalid();
  await verify(proof, `hello\n${port}\n${nonce}\n${challenge}`);
  const body = JSON.stringify(request);
  const input = encoder.encode(`request\n${port}\n${challenge}\nPOST\n${path}\n${body}`);
  const mac = hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, input)));
  const response = await send({ 'X-Prevue-Proof': challenge + ':' + mac }, body);
  const signature = response.headers.get('X-Prevue-Reply') || '';
  const prefix = `response\n${challenge}\n${response.status}\n`;
  if (!part || !response.ok) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    await verify(signature, prefix, bytes);
    if (part) throw invalid();
    return new Response(bytes, { status: response.status, headers: { 'Content-Type': response.headers.get('Content-Type') || '' } });
  }
  await verify(signature, prefix);
  ready?.();
  const reader = response.body!.getReader();
  let sequence = 0, pending = new Uint8Array();
  try {
    while (true) {
      const next = await reader.read();
      if (next.done) throw invalid();
      const combined = new Uint8Array(pending.length + next.value.length);
      combined.set(pending); combined.set(next.value, pending.length);
      pending = combined;
      while (pending.length >= 68) {
        const size = new DataView(pending.buffer, pending.byteOffset).getUint32(0);
        if (size > 64 * 1024 * 1024) throw invalid();
        if (pending.length < 68 + size) break;
        const data = pending.subarray(68, 68 + size);
        await verify(decoder.decode(pending.subarray(4, 68)), `chunk\n${challenge}\n${sequence++}\n`, data);
        await part(data);
        pending = pending.subarray(68 + size);
      }
    }
  } finally { await reader.cancel(); }
}

export const query = () => new URLSearchParams(access?.query ?? location.search);

export function preparationStatus(url: string, signal?: AbortSignal) {
  if (!access) return fetch(url, { signal });
  return signed(access.prep || access, {}, signal);
}

export function request(url: string, body?: unknown, signal?: AbortSignal, part?: Part, ready?: () => void) {
  const method = body === undefined ? 'GET' : 'POST';
  if (access) return signed(access, { path: url, method, body }, signal, part, ready);
  return fetch(url, body === undefined ? { signal } : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
}
