import { runMeasurement } from './measure.mts';
import { appendFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { Check } from './board-check.mts';
import { options } from './nfr_bench.mts';
import { capture, freePort } from './measure.mts';
const {
  values: { gradle, help },
} = parseArgs({ options: { gradle: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
if (help) {
  console.log('--gradle 은 대상 저장소의 Gradle로 리소스 APK를 다시 빌드합니다(승인 필요).');
  process.exit(0);
}
const a = options(['--resource-at', 'What are you interested in?']);
const b = new Check(a, await freePort());
async function values(text: string) {
  b.writeValues(text);
  return b.board(a.values);
}
async function build() {
  const task = ':app:processDemoDebugResources';
  const { code, stdout, stderr, ms } = await capture('./gradlew', ['--offline', '-q', task], {
    cwd: a.repo,
    timeout: 900000,
  });
  if (code) throw Error(`Gradle 실패(${code}): ${(stdout + stderr).slice(-1500)}`);
  console.log(`  Gradle ${task} ${(ms / 1000).toFixed(1)}초`);
}
async function restart() {
  await b.stop();
  await b.start();
  return b.board();
}
await runMeasurement(async () => {
  let dirty = false;
  try {
    await b.run(async () => {
      await b.start();
      const base = await b.board(),
        onBase = await b.focus(10);
      const edited = b.original!.replace(a.resource, 'Pick what you like');
      const first = await values(edited);
      b.check(
        '값만 넣었다(컴파일 없음 · 낡음 없음)',
        first.hot && !Object.keys(first.stale).length,
        JSON.stringify([first.lines, first.stale])
      );
      b.compare('고친 값의 그림이 원래와 다르다', first, base, true);
      b.compare('되돌리면 원래 그림(보드 전부)', await values(b.original!), base, false, true);
      b.compare('같은 값을 다시 넣으면 같은 그림', await values(edited), first);
      appendFileSync(b.file, '\n// resource-check\n');
      const after = await b.board();
      b.compare('코드를 컴파일한 뒤(새 로더)에도 넣은 값', after, first);
      b.check('인터랙티브(사설 로더)에도 넣은 값', (await b.focus(10)) !== onBase);
      if (!gradle) return;
      dirty = true;
      await build();
      b.compare('정답(Gradle + 재시작) == 값만 넣은 그림(보드 전부)', await restart(), after);
      b.restore();
      await build();
      dirty = false;
      b.compare('되돌려 빌드한 그림 == 처음 그림(보드 전부)', await restart(), base);
    });
  } finally {
    if (dirty && b.lastWrite === b.original) await build();
  }
  b.finish();
});
