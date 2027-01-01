import { existsSync, readFileSync } from 'node:fs';
import { type Call, CONTRACT, type Data, NETWORK_BLOCKED, NO_FREE_SEAT, repoKey, repoRoot, type Result } from './common.ts';
import { keyOf, keyOfStatus, type Seats, targetOf } from './seats.ts';

export type Target = { port: string; key: string; explicit: boolean };
type Context = { seats: Seats; call: Pick<Call, 'cwd' | 'portBase'>; preparing(key: string): string };
const findsRepository = new Set(['doctor', 'setup', 'warmup', 'paths']);
const locators = new Set(['path', 'target', 'files']);

type Declaration = { name: string; args: { name: string; kind: string }[] };
const commands: Declaration[] = JSON.parse(readFileSync(CONTRACT, 'utf8')).commands;

export function pathsOf(command: string, given: Data): string[] {
  const args = commands.find(item => item.name === command)?.args ?? [];
  const paths = args.flatMap(({ name, kind }) => locators.has(kind) && given[name] ? given[name] : []);
  return given.project ? [...paths, given.project] : paths;
}

export function previewsWithoutServer(value: Data, name: string): Data {
  if (value.server !== false) return value;
  return { ...value, error: 'No server — the composable index lives in it. Find the file that defines or previews ' +
    name + ' and call show with the absolute file path as target to start one' };
}

function error(message: string, code = 2, fields: Data = {}): Result {
  return [{ ok: false, error: message, ...fields }, code];
}

async function onlyServer(seats: Seats, command: string, given: Data): Promise<Target | Result> {
  const servers = await seats.live();
  if (servers.length === 1) return { port: servers[0][0], key: '', explicit: false };
  if (servers.length) {
    return error("Can't tell which repository — point at it with a file path or the project argument", 2, {
      servers: servers.map(([port, , repo]) => ({ port: Number(port), repo })),
    });
  }
  const unreachable = await seats.unreachable();
  if (unreachable.length) return error(NETWORK_BLOCKED, 3, { unreachable: unreachable.map(Number), networkBlocked: true });
  if (command === 'previews' && given.of) return [previewsWithoutServer({ ok: false, server: false }, given.of), 3];
  return error("No running server — point at a file path or the project argument to find that repository's seat", 3);
}

async function workingKey(launcher: Context, command: string) {
  const root = repoRoot(launcher.call.cwd);
  if (!root) return '';
  const key = repoKey(root);
  const seat = await launcher.seats.choose(key);
  const known = seat && keyOfStatus(await launcher.seats.status(seat)) || command === 'previews'
    || command === 'stop' && existsSync(launcher.preparing(key));
  return known ? key : '';
}

export async function discover(launcher: Context, command: string, given: Data, port = ''): Promise<Target | Result> {
  if (port) return { port, key: '', explicit: true };
  if (findsRepository.has(command) || command === 'stop' && (given.all || given.mine)) {
    return { port: String(launcher.call.portBase), key: '', explicit: false };
  }
  const paths = pathsOf(command, given);
  const selected = keyOf(paths);
  if (!selected && given.project) return error('No Gradle repository at ' + given.project);
  const key = selected || await workingKey(launcher, command);
  if (!key) return onlyServer(launcher.seats, command, given);
  const chosen = await launcher.seats.choose(key, ...targetOf(paths));
  return chosen ? { port: chosen, key, explicit: false } : error(NO_FREE_SEAT, 3);
}
