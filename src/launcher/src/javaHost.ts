import { spawnSync } from 'node:child_process';
import { globSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { binary, read } from './common.ts';
import { javaBinary, selectHost } from './host.ts';

const studio = 'Applications/Android Studio.app/Contents/jbr/Contents/Home';
export const studioHome = '/' + studio;

type JavaHost = {
  hasJava(home: string): boolean;
  searchPlaces(): { prefer: string[]; patterns: string[] };
  expand(pattern: string): string[];
  configuredHome(filename: string, value: string): string;
  daemonLog(path: string, repo: string): string;
  daemonStopped?(pid: string, gradle: string): boolean;
};

function hasExecutable(home: string) {
  return !!home && binary(join(home, 'bin', javaBinary));
}

function expand(pattern: string) {
  return globSync(pattern).sort();
}

export const javaHost = selectHost<JavaHost>({
  windows: {
    hasJava(home) {
      return hasExecutable(home) && !!statSync(join(home, 'lib/jvm.cfg'), { throwIfNoEntry: false })?.isFile();
    },
    searchPlaces() {
      const { ProgramFiles, JAVA_HOME } = process.env;
      return {
        prefer: [join(ProgramFiles || 'C:\\Program Files', 'Android/Android Studio/jbr')],
        patterns: JAVA_HOME ? [JAVA_HOME] : [],
      };
    },
    expand(pattern) {
      return /[*?]/.test(pattern) ? expand(pattern.replaceAll('\\', '/')) : [pattern];
    },
    configuredHome(filename, value) {
      return filename.endsWith('.properties') ? value.replace(/\\([\\:= ])/g, '$1') : value;
    },
    daemonLog: read,
  },
  posix: {
    hasJava: hasExecutable,
    searchPlaces() {
      const { JAVA_HOME, HOMEBREW_PREFIX, SDKMAN_DIR } = process.env;
      const brews = HOMEBREW_PREFIX ? [HOMEBREW_PREFIX] : ['/opt/homebrew', '/usr/local'];
      return {
        prefer: [studioHome, join(homedir(), studio)],
        patterns: [
          ...(JAVA_HOME ? [JAVA_HOME] : []),
          join(homedir(), 'Library/Java/JavaVirtualMachines/*/Contents/Home'),
          '/Library/Java/JavaVirtualMachines/*/Contents/Home',
          ...brews.map(prefix => join(prefix, 'opt/openjdk*/libexec/openjdk.jdk/Contents/Home')),
          join(SDKMAN_DIR || join(homedir(), '.sdkman'), 'candidates/java/*'),
        ],
      };
    },
    expand,
    configuredHome(filename, value) {
      return filename === '.gradle/config.properties' ? value.replace(/\\([:=])/g, '$1') : value;
    },
    daemonLog(path, repo) {
      const text = read(path);
      return text.includes(repo) ? text : '';
    },
    daemonStopped(pid, gradle) {
      const ps = spawnSync('ps', ['-axo', 'pid=,lstart=,command='], {
        encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' },
      });
      return !(ps.stdout || '').split('\n').some(line =>
        line.trim().split(/\s+/, 1)[0] === pid &&
        /org\.gradle\.launcher\.daemon\.bootstrap\.GradleDaemon\s+(\S+)/.exec(line)?.[1] === gradle);
    },
  },
});
