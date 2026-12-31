// viewer_url=$(python3 tools/viewer-up.py) && node tests/viewer/tooltip.mjs "$viewer_url"
// 공용 툴팁 층 — 브라우저 기본 툴팁이 없고, 첫 지연 · 옆 대상 즉시 · 키보드 포커스 · 닫기 · 뒤집기 · 상태 카드가 맞는지 본다.

import assert from "node:assert/strict";
import { viewerFile, openFile, requireServer, toBoard } from "./prevue-server.mjs";
import { openChrome, pause } from "./browser.mjs";
import { untilOperable } from "./interaction.mjs";

const viewer = process.argv[2];
assert(viewer, "node tests/viewer/tooltip.mjs <전용 프리뷰 서버 URL>");
await requireServer(viewer);
await openFile(viewer, "PearlPreviews.kt");
await toBoard(viewer);
let browser, checked = 0;
try {
  browser = await openChrome({ timeout: 15_000, wait: 15_000, poll: 40, diagnostics: null });
  const { send, evaluate, until } = browser;
  const check = (ok, name, detail) => { assert(ok, `${name} — ${JSON.stringify(detail)}`); checked++; console.log(`통과 ${checked}: ${name}`); };
  const move = (x, y, buttons = 0) => send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, buttons, button: buttons ? "left" : "none" });
  const press = (type, x, y) => send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
  const key = async (k, code, vk) => { for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: vk }); };
  const at = sel => evaluate(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(e=>e.getBoundingClientRect().height>0);if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,left:r.left,right:r.right,top:r.top,bottom:r.bottom}})()`);
  const bubble = () => evaluate(`(()=>{const t=document.querySelector('[data-tip-bubble]');const r=t.getBoundingClientRect();return {open:t.hasAttribute('data-open'),instant:t.hasAttribute('data-instant'),text:t.textContent,left:r.left,right:r.right,top:r.top,bottom:r.bottom}})()`);
  const rest = async () => { await move(640, 420); await pause(ms.warm + 200); };

  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: viewerFile(viewer) });
  await until(`!!document.querySelector('[data-tip-bubble]') && !!document.querySelector('#helpBtn')?.dataset.tip && !!document.querySelector('[data-part=card] [data-part=open]')`);
  const ms = await evaluate(`(()=>{const s=getComputedStyle(document.documentElement);const v=n=>parseFloat(s.getPropertyValue(n));return {delay:v('--tooltip-delay'),warm:v('--duration-medium2'),grace:v('--duration-short3')}})()`);
  check(ms.delay > 0 && ms.warm > 0 && ms.grace > 0, "지연 · 즉시 창 · 카드 유예가 시간 토큰에서 온다", ms);

  check(await evaluate(`document.querySelectorAll('[title]').length===0`), "브라우저 기본 툴팁(title)이 없다");

  await rest();
  const help = await at("#helpBtn");
  await move(help.x, help.y);
  await pause(ms.delay / 2);
  const early = await bubble();
  await pause(ms.delay / 2 + 150);
  const late = await bubble();
  check(!early.open && late.open && !late.instant && late.text === await evaluate(`document.querySelector('#helpBtn').dataset.tip`), "첫 툴팁은 지연 뒤에 뜬다", { early, late });

  const open = await at("#railOpen");
  await move(open.x, open.y);
  await pause(30);
  const next = await bubble();
  check(next.open && next.instant, "열린 채 옆 대상으로 옮기면 바로 뜬다", next);

  await key("Escape", "Escape", 27);
  await pause(30);
  check(!(await bubble()).open, "Esc 로 닫힌다");

  await rest();
  await move(help.x, help.y);
  await pause(ms.delay + 150);
  const hovered = (await bubble()).open;
  await key("Shift", "ShiftLeft", 16);
  await pause(30);
  check(hovered && !(await bubble()).open, "호버로 연 툴팁은 아무 키에나 닫힌다", { hovered });

  await rest();
  const status = await at("#status");
  await move(status.x, status.y);
  await pause(30);
  check(await evaluate(`document.querySelector('#status').hasAttribute('data-tip-open')`), "상태 카드는 지연 없이 열린다");
  const pop = await at("#status [role=tooltip]");
  await move(pop.x, status.bottom + 3);
  await pause(ms.grace / 2);
  await move(pop.x, pop.top + 10);
  await pause(ms.grace + 100);
  check(await evaluate(`document.querySelector('#status').hasAttribute('data-tip-open')`), "알약과 카드 사이 틈을 건너도 카드가 열려 있다");
  await rest();
  check(!(await evaluate(`document.querySelector('#status').hasAttribute('data-tip-open')`)), "카드 밖으로 나가면 닫힌다");

  await key("Tab", "Tab", 9);
  await evaluate(`document.querySelector('#helpBtn').focus()`);
  await pause(ms.delay + 150);
  const focused = await bubble();
  check(focused.open && await evaluate(`document.querySelector('#helpBtn').getAttribute('aria-describedby')==='pvTipText' && document.querySelector('#pvTipText').textContent===document.querySelector('#helpBtn').dataset.tip`),
    "키보드 포커스에 뜨고 설명으로 이어진다", focused);
  await key("Shift", "ShiftLeft", 16);
  await pause(30);
  check((await bubble()).open, "포커스로 연 툴팁은 키를 눌러도 남는다");
  await evaluate(`document.activeElement.blur()`);
  await rest();

  await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false }); await pause(200);
  await evaluate(`document.querySelector('[data-part=card] [data-part=open]').click()`);
  await untilOperable(until, `!document.querySelector('#focusView').hidden && !document.querySelector('#zoomInBtn')?.disabled`);
  const zoom = await at("#zoomInBtn");
  await move(zoom.x, zoom.y);
  await pause(ms.delay + 200);
  const flipped = await bubble();
  check(flipped.open && flipped.bottom <= zoom.top, "화면 아래쪽 독 버튼의 툴팁은 위로 뒤집힌다", { flipped, zoom });

  await rest();
  await press("mousePressed", 640, 420);
  for (let i = 1; i <= 8; i++) { await move(640 + (zoom.x - 640) * i / 8, 420 + (zoom.y - 420) * i / 8, 1); await pause(20); }
  await pause(ms.delay + 200);
  const dragging = await bubble();
  await press("mouseReleased", zoom.x, zoom.y);
  check(!dragging.open, "버튼을 누른 채 지나가면 뜨지 않는다", dragging);

  await rest();
  const width = await at("#rlW");
  assert(width, "한 장 화면에 너비 입력칸(#rlW)이 보인다");
  await move(width.x, width.y);
  await press("mousePressed", width.x, width.y);
  await press("mouseReleased", width.x, width.y);
  await move(640, 420);
  await pause(ms.delay + 200);
  check(await evaluate(`document.activeElement.id==='rlW'`) && !(await bubble()).open, "마우스로 누른 입력칸에는 포커스 툴팁이 뜨지 않는다");

  await rest();
  await evaluate(`document.querySelector('#pnSum').click()`);
  await until(`!document.querySelector('#pnBody').inert && getComputedStyle(document.querySelector('#pnBody')).visibility==='visible'`);
  await pause(200);
  const narrowPanel = await at("#pnBody");
  const narrowRow = await at('#pnPick [data-sel="original"]');
  const narrowNext = await at('#pnPick [data-sel="size"]');
  await move(narrowRow.x, narrowRow.y);
  await pause(ms.delay + 200);
  const narrowTip = await bubble();
  check(narrowTip.open && narrowTip.left >= narrowPanel.right && narrowTip.left >= narrowNext.right, "좁은 창 드롭다운 메뉴 줄 툴팁은 판 바깥 오른쪽에 떠 아래 줄을 가리지 않는다", { narrowTip, narrowPanel, narrowNext });
  await key("Escape", "Escape", 27);
  await pause(100);

  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await until(`document.querySelector('#pnFold')?.hasAttribute('data-tip-side')`);
  await pause(200);
  await rest();
  const widePanel = await at("#pnFold");
  const wideRow = await at('#pnPick [data-sel="original"]');
  const wideNext = await at('#pnPick [data-sel="size"]');
  await move(wideRow.x, wideRow.y);
  await pause(ms.delay + 200);
  const wideTip = await bubble();
  check(wideTip.open && wideTip.left >= widePanel.right && wideTip.left >= wideNext.right, "넓은 창 왼쪽 패널 메뉴 줄 툴팁은 판 바깥 오른쪽에 떠 아래 줄을 가리지 않는다", { wideTip, widePanel, wideNext });
  console.log(`툴팁 검사 ${checked}개 통과`);
} finally {
  await browser?.close();
}
