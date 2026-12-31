import { globSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { executionHome } from '../src/launcher/src/common.ts';
import { execute, root } from './dev_client.mts';

const fixture = join(root, 'fixtures/pearl');
export const board = join(fixture, 'feature/pearl/src/main/kotlin/com/example/pearl/feature/pearl/AdaptivePreviews.kt');
const say = (line: string) => console.error('viewer-up: ' + line);
export function stale(port: string, project = fixture, home = executionHome()) {
  const pid = statSync(join(home, 'servers', `server-${port}.pid`), { throwIfNoEntry: false });
  if (!pid) return false;
  return globSync('**/src/**/*', { cwd: project, exclude: ['**/build/**'], withFileTypes: true }).some(
    (f) => f.isFile() && statSync(join(f.parentPath, f.name)).mtimeMs > pid.mtimeMs
  );
}

export function holder(port: string, locks = join(root, '.cache/viewer-check')) {
  try {
    const pid = Number(readFileSync(join(locks, `server-${port}.lock`), 'utf8').trim());
    if (!Number.isSafeInteger(pid) || pid <= 0) return;
    try {
      process.kill(pid, 0);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EPERM') return;
    }
    return pid;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

export async function up(prevue = execute) {
  function check(answer: Awaited<ReturnType<typeof execute>>, why: string) {
    if (answer.code) throw new Error(why + '\n' + (answer.text || JSON.stringify(answer.data)));
  }
  async function doctor() {
    const { data, text } = await prevue('doctor', { file: board });
    if (!data || !Array.isArray(data.missing))
      throw new Error('doctor 응답을 읽지 못했다\n' + (text || JSON.stringify(data)));
    return {
      ...data,
      missing: data.missing as string[],
      viewer: String(data.viewer || ''),
      classpath: String(data.classpath || ''),
      resources: String(data.resourcesClasspath || ''),
    };
  }
  check(
    await prevue('setup', { offline: true }),
    '오프라인 setup 이 실패했다 — 받아 둔 툴체인이 없으면 사람이 MCP setup 을 승인해야 한다'
  );
  let state = await doctor();
  if (state.missing.includes('dump')) {
    say('덤프가 없다 — warmup(resourcesFrom=:app) (Gradle 한 번)');
    check(await prevue('warmup', { file: board, resourcesFrom: ':app', noOpen: true }), 'warmup 이 실패했다');
    state = await doctor();
  }
  if (!state.missing.length && state.viewer) {
    const { port } = new URL(state.viewer);
    if (stale(port)) {
      const pid = holder(port);
      if (pid)
        throw new Error(
          `픽스처 소스가 서버(${port})보다 새롭지만 viewer-check(pid ${pid})가 그 서버를 쓰고 있어 다시 띄우지 않는다 — 끝난 뒤 다시 부른다`
        );
      say(`픽스처 소스가 서버(${port})보다 새롭다 — 내리고 다시 띄운다`);
      check(await prevue('stop', { project: fixture }), 'stop 이 실패했다');
      state = await doctor();
    }
  }
  if (state.missing.length === 1 && state.missing[0] === 'server') {
    say('서버가 없다 — 감시와 브라우저 열기를 끄고 start');
    if (!state.classpath) throw new Error('doctor 응답에 클래스패스가 없다');
    check(
      await prevue('start', {
        classpath: state.classpath,
        show: board,
        noWatch: true,
        noOpen: true,
        ...(state.resources && { resourcesFrom: state.resources }),
      }),
      'start 가 실패했다'
    );
    state = await doctor();
  }
  if (state.missing.length || !state.viewer) throw new Error('준비가 끝나지 않았다\n' + JSON.stringify(state));
  say('준비됨');
  return state.viewer;
}

if (import.meta.main) {
  delete process.env.PREVUE_PORT;
  try {
    console.log(await up());
  } catch (error) {
    say((error as Error).message);
    process.exitCode = 1;
  }
}
