import assert from "node:assert/strict";
import { viewerFile, requireServer, toBoard } from "./prevue-server.mjs";
import { openChrome, pause, tokenValue } from "./browser.mjs";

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
    const go = document.querySelector('#cards [data-part=card] [data-part=open]'), t = go.querySelector('[data-part=open-label]'), gs = getComputedStyle(go), ts = getComputedStyle(t);
    return { hovered: go.closest('[data-part=card]').matches(':hover'), padLeft: parseFloat(gs.paddingLeft), marginLeft: parseFloat(ts.marginLeft),
      textW: t.getBoundingClientRect().width, opacity: parseFloat(ts.opacity) };
  })()`;
  const idle = `document.querySelector('#cards [data-part=card] [data-part=open]').getAnimations({ subtree: true }).length === 0`;
  // 첫 프레임 값과, 전환이 다 끝난 뒤 다시 잰 끝값을 함께 돌려준다.
  const hover = async () => {
    const at = await evaluate(`(() => { const r = document.querySelector('#cards [data-part=card] [data-part=stage]').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    await move(at.x, at.y);
    const first = await evaluate(`new Promise(done => requestAnimationFrame(() => done(${measure})))`);
    await until(idle);
    return { first, end: await evaluate(measure) };
  };
  const settled = `!document.querySelector('#cards [data-part=card] [data-part=open]').closest('[data-part=card]').matches(':hover') && ${idle}`;

  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await send("Page.navigate", { url: viewerFile(viewer) });
  await until(`!!document.querySelector('#cards [data-part=card] [data-part=stage] img')?.style.width && !!document.querySelector('#cards [data-part=card] [data-part=open] [data-part=open-label]')`, 30_000);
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
  {
    const alpha = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return 0; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? +p[3] : 1; };
    const shadeOf = async selector => {
      const s = await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)}),s=getComputedStyle(el);return {hover:el.matches(':hover'),bg:s.backgroundColor,shadow:s.boxShadow}})()`);
      const first = v => (v.match(/rgba?\([^)]+\)/g) || []).slice(0, 1);
      const layers = [s.bg, ...(s.shadow.includes("inset") ? first(s.shadow) : [])];
      return { hover: s.hover, bg: s.bg, a: 1 - layers.reduce((k, c) => k * (1 - alpha(c)), 1) };
    };
    const goSel = "#cards [data-part=card] [data-part=open]";
    const cardHover = await shadeOf(goSel);
    const goAt = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(goSel)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await move(goAt.x, goAt.y);
    await until(`document.querySelector(${JSON.stringify(goSel)}).matches(':hover') && ${idle}`);
    const goHover = await shadeOf(goSel);
    await send("Input.dispatchMouseEvent", { type: "mousePressed", ...goAt, button: "left", clickCount: 1 });
    const goPressed = await shadeOf(goSel);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1, buttons: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 1, y: 1, button: "left", clickCount: 1 });
    const pill = alpha(await evaluate(tokenValue("background-color", "--surface-container-high")));
    const hoverToken = alpha(await evaluate(tokenValue("background-color", "--state-hover")));
    const pressedToken = alpha(await evaluate(tokenValue("background-color", "--state-pressed")));
    const expectedHover = 1 - (1 - pill) * (1 - hoverToken);
    const expectedPressed = 1 - (1 - pill) * (1 - pressedToken);
    const near = (a, b) => Math.abs(a - b) < 0.01;
    check(goHover.hover && near(cardHover.a, pill) && near(goHover.a, expectedHover) && goHover.a > cardHover.a && goHover.bg === cardHover.bg,
      "카드 호버 상태에서 ▶ 버튼에 포인터를 올리면 알약 바탕 위에 호버 겹이 더해져 진해진다", { cardHover, goHover, pill, expectedHover });
    check(near(goPressed.a, expectedPressed) && goPressed.a > goHover.a && goPressed.bg === cardHover.bg,
      "▶ 버튼을 누르면 알약 바탕 위에 눌림 겹이 더해져 호버보다 더 진해진다", { goHover, goPressed, expectedPressed });
  }
  await move(1, 1);
  await until(settled);
  for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
  await evaluate(`document.querySelector('#cards [data-part=card] [data-part=open]').focus()`);
  await until(`document.querySelector('#cards [data-part=card] [data-part=open]').matches(':focus-visible')`);
  const focused = await evaluate(`new Promise(done => requestAnimationFrame(() => done(${measure})))`);
  check(focused.textW > 0 && focused.opacity === 1, "키보드 포커스로 펼칠 때는 전환 0ms로 즉시 보인다", focused);
  await evaluate(`document.querySelector('#cards [data-part=card] [data-part=open]').blur()`);
  console.log(`▶ 펼침 움직임 검사 ${checked}개 통과`);
} finally {
  await browser?.close();
}
