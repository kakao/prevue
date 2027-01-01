import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fail } from './common.ts';
import { applyAndroidHome, gradleWrapper, selectHost } from './host.ts';

export type Build = { command: string; args: string[]; options: { cwd: string; env: NodeJS.ProcessEnv; windowsVerbatimArguments?: boolean } };

type BuildHost = {
  gradle(cwd: string, args: string[], env: NodeJS.ProcessEnv): Build;
  bake(checkout: string, dist: string, env: NodeJS.ProcessEnv): Build;
};

function windowsGradle(cwd: string, args: string[], env: NodeJS.ProcessEnv): Build {
  if (cwd.startsWith('\\\\')) fail('The Windows Gradle wrapper needs a local or mapped drive, not a UNC working directory');
  env.HOME = homedir();
  applyAndroidHome(env);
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

const build = selectHost<BuildHost>({
  windows: {
    gradle: windowsGradle,
    bake(cwd, dist, env) {
      env.HOME = homedir();
      return { command: gitShell(), args: ['tools/bake-plugin.sh', dist.replaceAll('\\', '/')], options: { cwd, env } };
    },
  },
  posix: {
    gradle(cwd, args, env) {
      return { command: './' + gradleWrapper, args, options: { cwd, env } };
    },
    bake(cwd, dist, env) {
      return { command: 'sh', args: [join(cwd, 'tools/bake-plugin.sh'), dist], options: { cwd, env } };
    },
  },
});

export function gradle(cwd: string, args: string[], java: string): Build {
  return build.gradle(cwd, args, { ...process.env, JAVA_HOME: java });
}

export function bake(checkout: string, dist: string, java: string, offline: boolean): Build {
  return build.bake(checkout, dist, { ...process.env, JAVA_HOME: java, GRADLE_FLAGS: offline ? '--offline' : '' });
}
