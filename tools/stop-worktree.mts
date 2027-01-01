import { executionHome } from '../src/launcher/src/common.ts';
import { existsSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { Launcher } from '@prevue/launcher';
import { Seats } from '../src/launcher/src/seats.ts';
import { baked, emit, execute } from './dev_client.mts';

export async function stopPrevious(rootPath: string, homePath?: string, portBase?: number) {
  class PreviousInstallation extends Launcher {
    override readonly root = rootPath;
    override readonly home = homePath ?? executionHome();
    override readonly seats = new Seats(this.root, this.home, this.call.portBase);
  }
  return new PreviousInstallation(portBase ? { portBase } : {}).run('stop', { mine: true }, '');
}
async function stopBaked() {
  for (const name of ['runtime', 'cli']) {
    const dir = join(baked, name);
    if (!existsSync(dir)) continue;
    if (realpathSync(dir) !== dir) throw new Error('Refusing to stop a linked installation: ' + dir);
    if (name === 'runtime' && existsSync(join(dir, 'launcher/index.js'))) {
      return emit(await execute('stop', { mine: true }, { plugin: baked }));
    }
    if (existsSync(join(dir, 'launcher/locations.py'))) {
      const [data, code] = await stopPrevious(baked);
      console.log(JSON.stringify({ ...(data as object), exitCode: code }));
      return code;
    }
  }
  return 0;
}

if (import.meta.main) {
  if (process.argv.length !== 2) {
    console.error('usage: node tools/stop-worktree.mts');
    process.exit(1);
  }
  delete process.env.PREVUE_PORT;
  const code = emit(await execute('stop', { mine: true }));
  const second = await stopBaked();
  process.exitCode = code || second;
}
