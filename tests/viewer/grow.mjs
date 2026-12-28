import assert from "node:assert/strict";
import { serverFetch, viewerFile, openFile, requireServer, toBoard } from "./prevue-server.mjs";
import { openChrome, pause } from "./browser.mjs";
import { untilOperable } from "./interaction.mjs";

const viewer = process.argv[2];
assert(viewer, "node tests/viewer/grow.mjs <전용 프리뷰 서버 URL>");
await requireServer(viewer);
const CLICKS = 6;
let browser, checked = 0;
try {
  await toBoard(viewer);
  await openFile(viewer, "GrowingPreviews.kt");
  browser = await openChrome({ timeout: 15_000, wait: 20_000, poll: 80, diagnostics: null });
  const { send, evaluate, until } = browser;
  const check = async (expression, name) => { assert(await evaluate(expression), name); checked++; console.log(`통과 ${checked}: ${name}`); };
  const post = async (path, body) => { const r = await serverFetch(new URL(path, viewer), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); assert(r.ok, path); };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__errors=[];addEventListener('error',e=>__errors.push(e.message));addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));` });
  await send("Page.navigate", { url: viewerFile(viewer) });
  await until(`!!document.querySelector('#shot') && !!window.__errors`);
  await evaluate(`import('/js/store.js').then(m=>window.__store=m.store)`);
  await until(`!!__store.st?.board`);
  await post("/viewer/focus", { index: 0 });
  await untilOperable(until);
  await evaluate(`window.__minFullW=Infinity;(function watch(){const w=Number(document.querySelector('#shot').dataset.fullW);if(w)__minFullW=Math.min(__minFullW,w);requestAnimationFrame(watch)})()`);
  const truth = () => evaluate(`(async()=>{const url=__store.st.focus.imageUrl,img=new Image();img.src=await __picture(url);await img.decode();return {url,w:img.naturalWidth,h:img.naturalHeight,k:__store.st.focus.pxPerDp}})()`);
  let png = await truth(), stepH = 0;
  const fullW = png.w;
  for (let n = 1; n <= CLICKS; n++) {
    const before = png;
    const at = await evaluate(`(()=>{const r=document.querySelector('#shot').getBoundingClientRect(),s=Math.min(r.width/${before.w},r.height/${before.h});return {x:r.x+${before.w}/2*s,y:r.y+(${before.h}-24*${before.k})*s}})()`);
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
    await until(`__store.st.focus.imageUrl!==${JSON.stringify(before.url)}`).catch(() => {});
    await pause(400);
    png = await truth();
    stepH = png.h - before.h;
    assert(stepH > 0, `클릭 ${n} 이 버튼을 눌러 그림이 커진다 (${before.h} → ${png.h})`);
    console.log(`통과 ${++checked}: 클릭 ${n} 이 버튼을 눌렀다`);
    await untilOperable(until, `Number(document.querySelector('#shot').dataset.fullH)===${png.h}`);
    await check(`(i=>Number(i.dataset.fullW)===${png.w} && Number(i.dataset.fullH)===${png.h})(document.querySelector('#shot'))`, `클릭 ${n} 뒤 원래 크기가 정착 그림 ${png.w}×${png.h}`);
    await check(`(r=>Math.abs(r.height-r.width*${png.h}/${png.w})<=1)(document.querySelector('#stage').getBoundingClientRect())`, `클릭 ${n} 뒤 틀 비율이 그림 비율과 같다`);
  }
  const RAPID = 3, rapidBefore = png;
  for (let n = 1; n <= RAPID; n++) {
    const prevH = await evaluate(`Number(document.querySelector('#shot').dataset.fullH)`);
    const at = await evaluate(`(()=>{const i=document.querySelector('#shot'),w=Number(i.dataset.fullW),h=Number(i.dataset.fullH),r=i.getBoundingClientRect(),s=Math.min(r.width/w,r.height/h);return {x:r.x+w/2*s,y:r.y+(h-24*__store.st.focus.pxPerDp)*s}})()`);
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
    await until(`Number(document.querySelector('#shot').dataset.fullH)>${prevH}`);
    console.log(`통과 ${++checked}: 정착 전 연속 클릭 ${n} 이 라이브 크기를 키웠다`);
  }
  await until(`__store.st.focus.imageUrl!==${JSON.stringify(rapidBefore.url)}`).catch(() => {});
  await pause(400);
  png = await truth();
  assert(png.h === rapidBefore.h + RAPID * stepH, `정착 전 연속 클릭 ${RAPID}번이 모두 버튼에 닿았다 (${rapidBefore.h} → ${png.h}, 기대 ${rapidBefore.h + RAPID * stepH})`);
  console.log(`통과 ${++checked}: 정착 전 연속 클릭 ${RAPID}번이 모두 버튼에 닿았다`);
  await untilOperable(until, `Number(document.querySelector('#shot').dataset.fullH)===${png.h}`);
  await check(`__minFullW===${fullW}`, "스트림 중에도 원래 폭을 줄인 장으로 재지 않는다");
  await check(`__errors.length===0`, "브라우저 오류 0");
  await post("/viewer/exit", {});
  console.log(`총 ${checked}개 통과`);
} finally {
  await browser?.close();
}
