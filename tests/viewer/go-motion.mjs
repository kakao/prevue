import assert from "node:assert/strict";
import { requireServer, toBoard } from "./prevue-server.mjs";
import { openChrome, pause } from "./browser.mjs";

// 카드 호버 때 ▶ 버튼이 펼쳐지는 움직임을 잰다 — 움직임을 줄이면 호버 직후 이미 다 펼쳐져 있고, 기본은 아직 펼쳐지는 중이다.
// 보드가 있는 전용 서버면 된다. 펼침은 칸이 200px 이상인 카드에서만 일어나므로 창을 넓게 둔다.
const viewer = process.argv[2];
assert(viewer, "node tests/viewer/go-motion.mjs <전용 프리뷰 서버 URL>");
await requireServer(viewer);
await toBoard(viewer);
let browser, checked = 0;
try {
  browser = await openChrome({ timeout: 15_000, wait: 15_000, poll: 80, diagnostics: null });
  const { send, evaluate, until } = browser;
  const check = (ok, name, detail) => { assert(ok, `${name} — ${JSON.stringify(detail)}`); checked++; console.log(`통과 ${checked}: ${name}`, detail ?? ""); };
  const move = (x, y) => send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  // 호버를 보낸 뒤 첫 프레임에서 잰다 — 전환이 돌면 이 순간의 값은 끝값에 못 미친다.
  const measure = `(() => {
    const go = document.querySelector('#cards .card .go'), t = go.querySelector('.go-t'), gs = getComputedStyle(go), ts = getComputedStyle(t);
    return { hovered: go.closest('.card').matches(':hover'), padLeft: parseFloat(gs.paddingLeft), marginLeft: parseFloat(ts.marginLeft),
      textW: t.getBoundingClientRect().width, opacity: parseFloat(ts.opacity) };
  })()`;
  const idle = `document.querySelector('#cards .card .go').getAnimations({ subtree: true }).length === 0`;
  // 첫 프레임 값과, 전환이 다 끝난 뒤 다시 잰 끝값을 함께 돌려준다.
  const hover = async () => {
    const at = await evaluate(`(() => { const r = document.querySelector('#cards .card .cstage').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await move(at.x, at.y);
    const first = await evaluate(`new Promise(done => requestAnimationFrame(() => done(${measure})))`);
    await until(idle);
    return { first, end: await evaluate(measure) };
  };
  const settled = `!document.querySelector('#cards .card .go').closest('.card').matches(':hover') && ${idle}`;

  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await send("Page.navigate", { url: viewer });
  await until(`!!document.querySelector('#cards .card .cstage img')?.style.width && !!document.querySelector('#cards .card .go .go-t')`, 30_000);
  await move(1, 1);
  await until(settled);

  const reduced = await hover();
  check(reduced.first.hovered && reduced.end.textW > 0, "움직임을 줄여도 카드 호버가 잡히고 글자가 펼쳐진다", reduced);
  check(["padLeft", "marginLeft", "textW"].every(k => reduced.first[k] === reduced.end[k]), "움직임을 줄이면 호버 첫 프레임에 이미 끝까지 펼쳐져 있다", reduced);
  check(reduced.first.opacity < 1 && reduced.end.opacity === 1, "움직임을 줄여도 글자의 페이드는 남는다", reduced);

  await move(1, 1);
  await until(settled);
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
  await pause(100);
  const normal = await hover();
  check(normal.first.hovered && normal.end.textW > 0, "기본 설정에서도 호버가 잡히고 글자가 보인다", normal);
  check(["padLeft", "marginLeft", "textW"].every(k => normal.first[k] === normal.end[k]), "기본 설정에서도 폭과 여백은 첫 프레임부터 고정된다", normal);
  check(normal.first.opacity < 1 && normal.end.opacity === 1, "기본 설정에서는 글자 투명도만 페이드한다", normal);
  await move(1, 1);
  await until(settled);
  for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  await evaluate(`document.querySelector('#cards .card .go').focus()`);
  await until(`document.querySelector('#cards .card .go').matches(':focus-visible')`);
  const focused = await evaluate(`new Promise(done => requestAnimationFrame(() => done(${measure})))`);
  check(focused.textW > 0 && focused.opacity === 1, "키보드 포커스로 펼칠 때는 전환 0ms로 즉시 보인다", focused);
  await evaluate(`document.querySelector('#cards .card .go').blur()`);
  console.log(`▶ 펼침 움직임 검사 ${checked}개 통과`);
} finally {
  await browser?.close();
}
