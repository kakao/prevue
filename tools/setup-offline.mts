import { emit, execute } from './dev_client.mts';

process.exitCode = emit(await execute('setup', { offline: true }));
