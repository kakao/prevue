import { spawn, type SpawnOptions } from 'node:child_process';
import { statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, normalize } from 'node:path';
import { service as windowsService } from './windowsProcess.ts';

export const windows = process.platform === 'win32';

export function selectHost<T>(implementations: { windows: T; posix: T }): T {
  return windows ? implementations.windows : implementations.posix;
}

export const service = selectHost({
  windows: windowsService,
  posix: (command: string, args: string[], options: SpawnOptions) => spawn(command, args, { ...options, detached: true }),
});

export const gradleWrapper = windows ? 'gradlew.bat' : 'gradlew';
export const javaBinary = windows ? 'java.exe' : 'java';
export const supportsAot = !windows;
const sdkDefault = windows
  ? join(process.env.LOCALAPPDATA || join(homedir(), 'AppData/Local'), 'Android/Sdk')
  : join(homedir(), 'Library/Android/sdk');

export function androidHome(env: NodeJS.ProcessEnv) {
  return env.ANDROID_HOME || env.ANDROID_SDK_ROOT || sdkDefault;
}

export function applyAndroidHome(env: NodeJS.ProcessEnv) {
  if (!windows || env.ANDROID_HOME) return;
  const sdk = androidHome(env);
  if (statSync(sdk, { throwIfNoEntry: false })?.isDirectory()) env.ANDROID_HOME = sdk;
}

export function pathKey(path: string): string {
  return windows ? normalize(path).replaceAll('\\', '/').toLowerCase() : path;
}

export function serverJvmArgs(): string[] {
  return windows ? ['-Dstdout.encoding=UTF-8', '-Dstderr.encoding=UTF-8', '--enable-native-access=ALL-UNNAMED'] : [];
}
