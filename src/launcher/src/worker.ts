import * as bg from './background.ts';
import { type Data, NO_FREE_SEAT, objectOf, ResultError } from './common.ts';
import { Launcher } from './launcher.ts';
import * as prep from './prepare.ts';
import { keyOf, startPaths, targetOf } from './seats.ts';

function outcome(data: Data, code: number) {
  if (data.outcome) return data.outcome;
  if (data.needsEscalation) return 'NeedsEscalation';
  if (data.nextCall?.choose || data.need === 'choose') return 'NeedsChoice';
  if (data.ask) return 'NeedsApproval';
  if (data.tell || data.networkBlocked) return 'Blocked';
  if (code === 3) return 'NoServer';
  return !code && data.ok !== false ? 'Done' : 'Failed';
}

function reply(command: string, result: string | Data, code: number) {
  if (typeof result === 'string' && (!result.trim() || command === 'log')) {
    if (result) process.stdout.write(result + '\n');
    return code;
  }
  const data = typeof result === 'string' ? objectOf(result) : result;
  if (typeof result === 'string' && !Object.keys(data).length) process.stdout.write(result + '\n');
  else {
    const header: Data = { ok: data.ok };
    if (command === 'warmup' || command === 'setup') header.outcome = outcome(data, code);
    if (command === 'start') Object.assign(header, { rendered: null, fresh: null });
    process.stdout.write(JSON.stringify({ ...header, ...data, exitCode: code }) + '\n');
  }
  return code;
}

async function main(input: Data) {
  const { command, arguments: given, call } = input;
  if (command === 'serve') return prep.serve(input.directory);
  if (command === 'background') return bg.run(input.record, input.log, input.runs, input.task, input.argv);
  let { port = '', key = '' } = input;
  try {
    const launcher = new Launcher(call);
    if (process.send) {
      const result = await launcher.run(command, given, port, key);
      process.send(result);
      return result[1];
    }
    if (command === 'autostart') {
      const [result, code, started] = await launcher.startFor(given, port);
      process.stdout.write(JSON.stringify({ result, code, port: started }) + '\n');
      return code;
    }
    if (command === 'start') {
      port ||= process.env.PREVUE_PORT;
      if (!port) {
        const paths = startPaths(given);
        key = keyOf(paths);
        port = key ? await launcher.seats.choose(key, ...targetOf(paths)) : String(launcher.call.portBase);
        if (!port) return reply(command, { ok: false, error: NO_FREE_SEAT }, 3);
      }
    }
    return reply(command, ...await launcher.run(command, given, port, key));
  } catch (error) {
    if (!(error instanceof ResultError)) throw error;
    const { response: result, code } = error;
    process.stdout.write(JSON.stringify(command === 'autostart' ? { result, code, port: null } : result) + '\n');
    return code;
  }
}

process.exitCode = await main(JSON.parse(process.argv[2]));
