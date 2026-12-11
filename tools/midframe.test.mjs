import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { extractJpegFrames, parseArgs } from './midframe.mjs';

const execFileAsync = promisify(execFile);

test('parseArgs parses web and stream options', () => {
  const web = parseArgs(['http://127.0.0.1:6006', '--at', '0,0.5,1', '--click', '.btn', '--out', '.cache/out']);
  assert.equal(web.url, 'http://127.0.0.1:6006');
  assert.deepEqual(web.at, [0, 0.5, 1]);
  assert.equal(web.click, '.btn');
  assert.equal(web.out, '.cache/out');
  assert.equal(web.stream, false);

  const stream = parseArgs(['http://127.0.0.1:8811', '--stream', '--duration', '500', '--every', '50', '--touch', '100,200']);
  assert.equal(stream.stream, true);
  assert.equal(stream.duration, 500);
  assert.equal(stream.every, 50);
  assert.deepEqual(stream.touch, { x: 100, y: 200 });
});

test('parseArgs rejects invalid ratio or missing url', () => {
  assert.throws(() => parseArgs(['http://127.0.0.1:6006', '--at', '1.5']));
  assert.throws(() => parseArgs(['--stream']));
});

test('extractJpegFrames extracts complete frames and keeps trailing partial frame', () => {
  const f1 = Buffer.from([0xff, 0xd8, 0x01, 0x02, 0xff, 0xd9]);
  const f2 = Buffer.from([0xff, 0xd8, 0x03, 0x04, 0xff, 0xd9]);
  const partial = Buffer.from([0xff, 0xd8, 0x05]);
  const combined = Buffer.concat([Buffer.from('--frame\r\n\r\n'), f1, Buffer.from('\r\n--frame\r\n\r\n'), f2, partial]);
  const { frames, rest } = extractJpegFrames(combined);
  assert.equal(frames.length, 2);
  assert.deepEqual(frames[0], f1);
  assert.deepEqual(frames[1], f2);
  assert.deepEqual(rest, partial);
});

test('midframe CLI captures mock MJPEG stream frames and sends touch payload', async () => {
  const f1 = Buffer.from([0xff, 0xd8, 0xaa, 0xbb, 0xff, 0xd9]);
  const f2 = Buffer.from([0xff, 0xd8, 0xcc, 0xdd, 0xff, 0xd9]);
  let touchBody = null;
  const server = createServer((req, res) => {
    if (req.url === '/viewer/touch' && req.method === 'POST') {
      const chunks = [];
      req.on('data', c => chunks.push(c));
      req.on('end', () => {
        touchBody = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"ok":true}');
      });
      return;
    }
    if (req.url === '/stream') {
      res.writeHead(200, { 'Content-Type': 'multipart/x-mixed-replace; boundary=frame' });
      res.write(Buffer.concat([Buffer.from('--frame\r\nContent-Type: image/jpeg\r\n\r\n'), f1, Buffer.from('\r\n')]));
      setTimeout(() => {
        res.write(Buffer.concat([Buffer.from('--frame\r\nContent-Type: image/jpeg\r\n\r\n'), f2, Buffer.from('\r\n')]));
        res.end();
      }, 30);
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const outDir = await mkdtemp(join(tmpdir(), 'midframe-test-'));
  try {
    const { stdout } = await execFileAsync('node', [
      'tools/midframe.mjs',
      `http://127.0.0.1:${port}`,
      '--stream',
      '--duration', '500',
      '--every', '0',
      '--touch', '120,240',
      '--out', outDir,
    ]);
    const files = stdout.trim().split('\n').filter(Boolean);
    assert.equal(files.length, 2);
    assert.deepEqual(touchBody, { type: 'tap', x: 120, y: 240 });
    assert.deepEqual(await readFile(files[0]), f1);
    assert.deepEqual(await readFile(files[1]), f2);
  } finally {
    server.close();
    await rm(outDir, { recursive: true, force: true });
  }
});
