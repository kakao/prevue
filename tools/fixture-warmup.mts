import { readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { json } from 'node:stream/consumers';
import { emit, execute } from './dev_client.mts';

const init = join(process.env.GRADLE_USER_HOME || join(homedir(), '.gradle'), 'init.d');
try {
  if (readdirSync(init, { withFileTypes: true }).some((entry) => entry.isFile() || entry.isSymbolicLink())) {
    console.error(init + ' 에 init 스크립트가 있다');
    process.exit(1);
  }
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}
const input = await json(process.stdin);
if (!input || typeof input !== 'object') throw new Error('Expected warmup arguments');
process.exitCode = emit(await execute('warmup', { ...input, noOpen: true }));
