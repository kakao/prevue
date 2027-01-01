import assert from "node:assert/strict";
import { serverFetch, viewerFile, openFile, requireServer } from "./prevue-server.mjs";
import { openChrome, pause } from "./browser.mjs";
import { untilOperable } from "./interaction.mjs";

const viewer = process.argv[2];
assert(viewer, "node tests/viewer/tabs.mjs <전용 프리뷰 서버 URL>");
await requireServer(viewer);
await openFile(viewer, "AdaptivePreviews.kt");
let browser, checked = 0;
try {
  browser = await openChrome({ wait: 8000, poll: 80, diagnostics: null });
  const post = async (path, body) => {
    const r = await serverFetch(new URL(path, viewer), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    assert(r.ok, path); return r.json();
  };
  const prepare = async ({ send }) => {
    await send("Page.enable");
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__errors=[];window.__loads=1;addEventListener('error',e=>__errors.push(e.message));addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));` });
  };
  const check = async (page, expression, name) => { assert(await page.evaluate(expression), name); console.log(`통과 ${++checked}: ${name}`); };
  await post("/viewer/exit", {});
  await post("/focus", { index: 0, on: true, size: "original" });
  const first = browser;
  await prepare(first);
  await first.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await first.send("Page.navigate", { url: viewerFile(viewer) });
  await untilOperable(first.until, `document.querySelector('#rlW').value.length>0`);
  const tabs = [first];
  for (let i = 0; i < 3; i++) {
    const { targetId } = await first.send("Target.createTarget", { url: "about:blank" });
    const page = await browser.connect(targetId);
    await prepare(page);
    tabs.push(page);
    await page.send("Page.navigate", { url: viewerFile(viewer) });
  }
  await first.send("Page.bringToFront");
  for (const page of tabs.slice(1)) {
    await page.until(`document.hidden && document.querySelector('#shot')?.dataset.url?.startsWith('/stream')!==true`);
  }
  await check(first, `!document.hidden && document.querySelector('#shot').dataset.url?.startsWith('/stream')`, "4개 탭 중 보이는 탭만 스트림 유지");
  await first.evaluate(`window.__touches=[];const base=window.fetch;window.fetch=async(u,...a)=>{const envelope=JSON.parse(a[0]?.body||'{}');const entry=envelope.path?.endsWith('/touch')?{done:false,body:envelope.body}:null;if(entry)__touches.push(entry);const r=await base(u,...a);if(entry)entry.done=r.ok;return r};`);
  const point = await first.evaluate(`fetch('/viewer/catchup',{method:'POST',headers:{'Content-Type':'application/json'}}).then(r=>r.json()).then(d=>fetch(d.treeUrl)).then(r=>r.json()).then(d=>{const nodes=[];const walk=ns=>ns.forEach(n=>{if(n.name==='Text'&&n.fileName==='FilterScreen.kt'&&n.lineNumber===57)nodes.push(n);walk(n.children||[])});walk(d.composeViewInfo);const n=nodes.sort((a,b)=>a.bounds[0]-b.bounds[0])[1].bounds;const img=document.querySelector('#shot'),r=img.getBoundingClientRect(),k=r.width/Number(img.dataset.fullW);return{x:r.x+(n[0]+n[2])/2*k,y:r.y+(n[1]+n[3])/2*k}})`);
  await first.evaluate(`{
    const shot = document.querySelector('#shot');
    window.__frameTypes = [];
    shot.addEventListener('load', async function track() {
      if (!__touches.length || !shot.dataset.url?.startsWith('/stream')) return;
      const index = __frameTypes.push(null) - 1;
      const frame = await fetch(shot.currentSrc);
      __frameTypes[index] = frame.headers.get('Content-Type');
      if (__frameTypes[index] === 'image/png' && __frameTypes.includes('image/jpeg')) shot.removeEventListener('load', track);
    });
  }`);
  for (const type of ["mousePressed", "mouseReleased"]) await first.send("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
  await first.until(`__touches.length===2 && __touches.every(t=>t.done)`, 2500);
  await check(first, `__touches[0].body.type==='press' && __touches[1].body.type==='release'`, "여러 탭에서도 실제 누름과 뗌의 응답 완료");
  await first.until(`__frameTypes.includes('image/jpeg') && __frameTypes.at(-1)==='image/png'`);
  let cards = 0;
  const walk = ns => { for (const n of ns) { if (n.name === "DrinkCard" && n.fileName === "FilterScreen.kt") cards++; walk(n.children || []); } };
  for (const end = Date.now() + 3000; Date.now() < end;) {
    const caught = await post("/viewer/catchup", {});
    const tree = await serverFetch(new URL(caught.treeUrl, viewer)).then(r => r.json());
    cards = 0; walk(tree.composeViewInfo);
    if (cards === 3) break;
    await pause(100);
  }
  assert.equal(cards, 3, "과일티 칩이 실제 레이아웃을 세 잔으로 바꾼다"); console.log(`통과 ${++checked}: 실제 필터 결과가 세 잔으로 변경`);
  await post("/focus", { index: 0, on: true, size: "673x841" });
  const last = tabs.at(-1);
  await last.send("Page.bringToFront");
  await untilOperable(last.until, `document.querySelector('#rlW')?.value==='673'`);
  await check(last, `document.querySelector('#rlH').value==='841' && __errors.length===0`, "숨겨진 동안 에이전트가 바꾼 크기를 복귀 즉시 반영");
  await first.until(`document.hidden && !document.querySelector('#shot').dataset.url?.startsWith('/stream')`);
  await last.evaluate(`window.__retained=42`);
  await first.send("Page.bringToFront"); await first.until(`document.querySelector('#rlW').value==='673'`);
  await last.send("Page.bringToFront"); await last.until(`document.querySelector('#shot').dataset.url?.startsWith('/stream')`);
  await check(last, `__retained===42 && __errors.length===0`, "탭 복귀가 연결 오류나 페이지 재시작으로 처리되지 않음");
  for (const page of tabs) await check(page, `__errors.length===0`, "탭의 브라우저 오류 0");
  console.log(`총 ${checked}개 통과`);
} finally {
  await browser?.close();
}
