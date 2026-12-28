import assert from "node:assert/strict";
import { serverFetch, viewerFile, openFile, requireServer, toBoard } from "./prevue-server.mjs";
import { openChrome, pause } from "./browser.mjs";
import { untilOperable } from "./interaction.mjs";

const viewer = process.argv[2];
assert(viewer, "node tests/viewer/restless.mjs <전용 프리뷰 서버 URL>");
await requireServer(viewer);
let browser, checked = 0;
try {
  await toBoard(viewer);
  await openFile(viewer, "RestlessPreviews.kt");
  browser = await openChrome({ timeout: 15_000, wait: 12_000, poll: 80, diagnostics: null });
  const { send, evaluate, until } = browser;
  const check = async (expression, name) => { assert(await evaluate(expression), name); checked++; console.log(`통과 ${checked}: ${name}`); };
  const post = async (path, body) => { const r = await serverFetch(new URL(path, viewer), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); assert(r.ok, path); };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__errors=[];addEventListener('error',e=>__errors.push(e.message));addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));` });
  await send("Page.navigate", { url: viewerFile(viewer) });
  await until(`!!document.querySelector('#shot') && !!window.__errors`);
  await evaluate(`import('/js/store.js').then(m=>window.__store=m.store)`);
  await until(`!!__store.st?.board`);
  await post("/viewer/focus", { index: 0 });
  await untilOperable(until, `document.querySelector('#shot').naturalWidth > 0`);
  const live = `!document.querySelector('#stage').classList.contains('resize-hidden') && !document.querySelector('#resizeScene').classList.contains('await-live')`;
  const aspect = (w, h) => `Math.abs(document.querySelector('#shot').naturalWidth/document.querySelector('#shot').naturalHeight-${w / h})<.02`;
  await post("/viewer/resize", { size: "400x700" });
  await untilOperable(until, `__store.st.focus.size?.widthDp===400 && ${live} && ${aspect(400, 700)}`);
  await pause(500);
  const still = await evaluate(`__store.st.focus.imageUrl`);
  await evaluate(`window.__hidden=0;window.__watch=setInterval(()=>{if(!(${live}))__hidden++},16)`);
  await post("/viewer/resize", { size: "original" });
  await until(`!__store.st.focus.size && ${aspect(360, 200)}`);
  await pause(1500);
  await check(`__store.st.focus.inPlace===true && __store.st.focus.imageUrl===${JSON.stringify(still)}`, "쉬지 않는 프리뷰는 원래 크기로 돌아가도 정착 그림을 보내지 않는다");
  await check(`(clearInterval(__watch),__hidden===0) && ${live} && ${aspect(360, 200)}`, "원래 크기로 돌아가는 세션 유지 전환은 정착 그림을 기다리지 않고 라이브 그림이 그대로 따라온다");
  await post("/viewer/resize", { size: "300x600" });
  await untilOperable(until, `__store.st.focus.size?.widthDp===300 && ${live} && ${aspect(300, 600)}`);
  await check(`${live} && ${aspect(300, 600)}`, "그 뒤의 크기 바꾸기도 라이브 그림이 따라온다");
  await check(`__errors.length===0`, "페이지 오류가 없다");
  await post("/viewer/exit", {});
  console.log(`총 ${checked}개 통과`);
} finally {
  await browser?.close();
}
