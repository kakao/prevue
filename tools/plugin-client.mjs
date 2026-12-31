import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [runtime, request] = process.argv.slice(2);
const [command, given, port] = JSON.parse(request);
const { bindLauncher, runAgent } = await import(pathToFileURL(join(runtime, 'clients/agent.js')));
const launcher = await import(pathToFileURL(join(runtime, 'launcher/index.js')));
const answer = await runAgent(command, given, bindLauncher(launcher), {
  cwd: launcher.workingDirectory(), port: port ? Number(port) : undefined,
});
if (answer.text) process.stdout.write(answer.text + '\n');
if (answer.data) process.stdout.write(JSON.stringify(answer.data) + '\n');
process.exitCode = answer.code;
