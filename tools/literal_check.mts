import { runMeasurement } from './measure.mts';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { Check } from './board-check.mts';
import { options } from './nfr_bench.mts';
import { freePort } from './measure.mts';
const b = new Check(options([]), await freePort());
const other = join(b.spike, 'LiteralCheckOther.kt');
const body = 'package com.google.samples.apps.nowinandroid.feature.foryou.impl\n\nfun literalCheckOther(): Int = 1\n';
function save(pad: number, tail = '') {
  writeFileSync(
    b.file,
    b.text.replace('contentPadding = PaddingValues(16.dp)', `contentPadding = PaddingValues(${pad}.dp)`) + tail
  );
  return b.board();
}
await runMeasurement(async () => {
  await b.run(async () => {
    writeFileSync(other, body);
    await b.start();
    const c40 = await save(40),
      p80 = await save(80);
    b.check('80은 빠른 경로', p80.hot, JSON.stringify(p80.lines));
    b.compare('80은 40과 그림이 다르다', p80, c40, true);
    b.compare('빠른 경로 40 == 컴파일 40(보드 전부)', await save(40), c40, false, true);
    b.compare('컴파일 80 == 빠른 경로 80(보드 전부)', await save(80, '\n// compile\n'), p80);
    const p120 = await save(120, '\n// compile\n');
    b.check('120은 빠른 경로', p120.hot, JSON.stringify(p120.lines));
    const off = b.offset();
    writeFileSync(other, body + '// changed\n');
    for (let i = 0; !b.reload(off).some((line) => line.includes('LiteralCheckOther')); i++) {
      if (i >= 300) throw Error('LiteralCheckOther 컴파일 시간 초과');
      await delay(100);
    }
    b.compare('다른 파일을 컴파일한 뒤(새 로더)에도 120', await b.board(), p120);
    const fast = await b.focus(0);
    b.compare('컴파일 120 == 빠른 경로 120(보드 전부)', await save(120, '\n// compile 2\n'), p120);
    b.check('인터랙티브 진입(사설 로더): 빠른 경로 == 컴파일', fast === (await b.focus(0)));
  });
  b.finish();
});
