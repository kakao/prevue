import { homedir } from 'node:os';
import { join, normalize } from 'node:path';

export const windows = process.platform === 'win32';
export const gradleWrapper = windows ? 'gradlew.bat' : 'gradlew';
export const javaBinary = windows ? 'java.exe' : 'java';
export const sdkDefault = windows
  ? join(process.env.LOCALAPPDATA || join(homedir(), 'AppData/Local'), 'Android/Sdk')
  : join(homedir(), 'Library/Android/sdk');

export function pathKey(path: string): string {
  return windows ? normalize(path).replaceAll('\\', '/').toLowerCase() : path;
}

export function serverJvmArgs(): string[] {
  return windows ? ['-Dstdout.encoding=UTF-8', '-Dstderr.encoding=UTF-8', '--enable-native-access=ALL-UNNAMED'] : [];
}
