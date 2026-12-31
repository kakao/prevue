import { resolve } from 'node:path';
import { baked, client, emit, execute } from '../../tools/dev_client.mts';
const project = process.cwd(),
  plugin = baked;
if (process.argv[2] === 'stop') {
  const {
    launcher: { Launcher, repoKey },
  } = await client(plugin);
  if ((await new Launcher().seats.repoServers(repoKey(project), 2, true)).length)
    process.exitCode = emit(await execute('stop', { project }, { plugin }));
} else if (process.argv[2] === 'warmup') {
  process.exitCode = emit(await execute('warmup', { file: resolve(process.argv[3]), noOpen: true }, { plugin }));
} else throw Error('stop | warmup');
