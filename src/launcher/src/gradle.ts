import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fail } from './common.ts';
import { gradleWrapper, sdkDefault, windows } from './host.ts';

export type Build = { command: string; args: string[]; options: { cwd: string; env: NodeJS.ProcessEnv; windowsVerbatimArguments?: boolean } };

export function gradle(cwd: string, args: string[], java: string): Build {
  const env: NodeJS.ProcessEnv = { ...process.env, JAVA_HOME: java };
  if (!windows) return { command: './' + gradleWrapper, args, options: { cwd, env } };
  if (cwd.startsWith('\\\\')) fail('The Windows Gradle wrapper needs a local or mapped drive, not a UNC working directory');
  env.HOME = homedir();
  const sdk = env.ANDROID_SDK_ROOT || sdkDefault;
  if (!env.ANDROID_HOME && statSync(sdk, { throwIfNoEntry: false })?.isDirectory()) env.ANDROID_HOME = sdk;
  const params = args.map((arg, i) => {
    if (/["\r\n\0]/.test(arg)) fail('Windows Gradle arguments cannot contain quotes, line breaks or NUL');
    const name = 'PREVUE_GRADLE_ARG_' + i;
    env[name] = arg.replace(/\\+$/, '$&$&');
    return `"%${name}%"`;
  });
  return {
    command: join(process.env.SystemRoot || 'C:\\Windows', 'System32/cmd.exe'),
    args: ['/d', '/v:off', '/s', '/c', `.\\${gradleWrapper} ${params.join(' ')}`],
    options: { cwd, env, windowsVerbatimArguments: true },
  };
}

function gitShell() {
  const paths = (process.env.PATH || '').split(delimiter).filter(path => /[\\/]Git[\\/](?:cmd|bin)$/i.test(path));
  const candidates = paths.map(dir => join(dir, '../bin/sh.exe'));
  candidates.push(join(process.env.ProgramFiles || 'C:\\Program Files', 'Git/bin/sh.exe'));
  return candidates.find(existsSync) || 'sh';
}

export function bake(checkout: string, dist: string, java: string, offline: boolean): Build {
  const env = { ...process.env, JAVA_HOME: java, GRADLE_FLAGS: offline ? '--offline' : '', ...(windows ? { HOME: homedir() } : {}) };
  return {
    command: windows ? gitShell() : 'sh',
    args: windows ? ['tools/bake-plugin.sh', dist.replaceAll('\\', '/')] : [join(checkout, 'tools/bake-plugin.sh'), dist],
    options: { cwd: checkout, env },
  };
}
