import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { serverFetch, viewerFile, requireServer, toBoard } from "./prevue-server.mjs";
import { openChrome, pause, tokenValue } from "./browser.mjs";
import { untilOperable, untilStageStill } from "./interaction.mjs";

// 전용 워크트리로 fixtures/pearl의 AdaptivePreviews.kt를 먼저 연다. 첫 카드를 조작한다.
const viewer = process.argv[2];
assert(viewer, "node tests/viewer/resize.mjs <전용 프리뷰 서버 URL>");
await requireServer(viewer);
let browser, checked = 0;
try {
  browser = await openChrome({ timeout: 15_000, wait: 12_000, poll: 80, diagnostics: null });
  const { send, evaluate, until } = browser;
  const check = async (expression, name) => { assert(await evaluate(expression), name); checked++; console.log(`통과 ${checked}: ${name}`); };
  const t = async (key, args = {}) => {
    const text = await evaluate(`import('/js/strings.js').then(m=>m.phrase(${JSON.stringify(key)},${JSON.stringify(args)}))`);
    assert(text && text !== key, `${await evaluate("document.documentElement.lang")} 사전에 ${key} 가 없다`);
    return text;
  };
  const click = async (selector, modifiers = 0) => {
    const at = await evaluate(`(() => {const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1, modifiers });
  };
  const beginFoldProbe = () => evaluate(`window.__foldFrames=[];window.__foldProbe=true;(()=>{
    const tick=()=>{if(!__foldProbe)return;const rig=document.querySelector('#rig');
      if(!rig.hidden)__foldFrames.push(rig.querySelector('.leaf').style.transform);
      requestAnimationFrame(tick)};requestAnimationFrame(tick)})()`);
  const endFoldProbe = async name => {
    await untilOperable(until);
    const frames=await evaluate(`__foldProbe=false;__foldFrames`);
    assert(new Set(frames).size>=10, name+' 실제 모션 프레임: '+frames.length);
    console.log(`통과 ${++checked}: ${name} 실제 버튼 → 서버 응답 → 접기 모션`);
  };
  const key = async name => {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: name, code: name });
  };
  // 크기 · 기기 목록은 조작 독의 메뉴 안에 있다(D-167) — 열고 고른다. 고르면 메뉴는 닫힌다.
  const openMenu = async () => {
    if (await evaluate(`document.querySelector('#pnSum').getAttribute('aria-expanded')!=='true'`)) await click("#pnSum");
    await until(`getComputedStyle(document.querySelector('#pnBody')).visibility==='visible' && !document.querySelector('#pnBody').inert`); await pause(250);
  };
  // 기기가 늘어 1000px 창에서는 목록이 메뉴 안에서 스크롤된다 — 칸을 보이는 자리로 가져온 뒤 누른다
  const choose = async sel => { await openMenu(); await evaluate(`document.querySelector('#pnPick [data-sel="${sel}"]').scrollIntoView({ block: 'nearest' })`); await pause(100); await click(`#pnPick [data-sel="${sel}"]`); };
  const orient = async orientation => {
    await click("#dcRot");
    await until(`document.querySelector('#dcRot').getAttribute('aria-expanded')==='true'`);
    await pause(250);
    await click(`#dcOrientMenu [data-orientation="${orientation}"]`);
    await untilOperable(until, `__store.st.focus.size?.orientation===${JSON.stringify(orientation)}`);
  };
  const settledRuler = () => untilOperable(until, `Number(document.querySelector('#rlW').value)===Math.round(__store.st.focus.size.widthDp) && Number(document.querySelector('#rlH').value)===Math.round(__store.st.focus.size.heightDp)`);
  const pick = async (sel, expected) => {
    await choose(sel);
    await until(`__store.st.focus.size?.${expected}`);
    await settledRuler();
  };
  const jump = async key => {
    await click(`#pnSl [data-jump="${key}"]`);
    await until(`__store.st.focus.size?.key===${JSON.stringify(key)}`);
    await settledRuler();
    await untilStageStill(evaluate);
  };
  const post = async (path, body) => { const r = await serverFetch(new URL(path, viewer), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); assert(r.ok, path); };
  await toBoard(viewer);
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__errors=[];window.__replaying=false;const ES=EventSource;window.EventSource=class extends ES{constructor(...a){super(...a);window.__events=this;this.addEventListener('message',e=>{if(__replaying&&e.isTrusted)e.stopImmediatePropagation()})}};addEventListener('error',e=>__errors.push(e.message));addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));` });
  await send("Page.navigate", { url: viewerFile(viewer) });
  await until(`!!document.querySelector('#shot') && !!window.__errors`);
  await evaluate(`import('/js/store.js').then(m=>window.__store=m.store)`);
  await until(`!!__store.st`);
  await evaluate("window.__stage = document.querySelector('#stage'); window.__parent = __stage.parentElement; void 0");
  await post("/viewer/focus", { index: 0 });
  await untilOperable(until, `document.querySelector('#shot').naturalWidth > 0`);
  await check(`!document.querySelector('#resizeScene').hidden && document.querySelector('#stage')===__stage && __stage.parentElement===__parent`, "인터랙티브에서 무대와 부모를 유지하고 피커 표시");
  await post("/viewer/resize", { size: "original" });
  await untilOperable(until, `!__store.st.focus.size`);
  // 기기 독의 폭 상한 — 독의 조작 버튼이 아이콘만이라 가장 넓은 독(펼친 접는 기기, 영어)이 인셋 영역 보기 칸까지 522px 안팎이다(1000 창 실측). 버튼에 글자가 돌아오면 넘는다.
  const DOCK_MAX = 536;
  const dockAt = `(()=>{const p=document.querySelector('#panel'),t=p.getBoundingClientRect(),w=document.documentElement.clientWidth,b=document.querySelector('#back').getBoundingClientRect(),r=document.querySelector('#barR').getBoundingClientRect(),low=document.body.classList.contains('panel-low');return t.left>=0 && t.right<=w && t.height<48 && (low ? t.top>=48 && t.bottom<=104 : t.top>=0 && t.bottom<=48 && t.left>=b.right && t.right<=r.left) && document.elementFromPoint(t.left+t.width/2,t.top+t.height/2)?.closest('#panel') && [...p.children].every(c=>{const q=c.getBoundingClientRect();return !q.width||getComputedStyle(c).position==='fixed'||(q.left>=t.left&&q.right<=t.right)})})()`;
  const zoomAt = `(()=>{const z=document.querySelector('#zoomCtl'),q=z.getBoundingClientRect(),w=document.documentElement.clientWidth;return !document.querySelector('#panel').contains(z) && w-q.right>=8 && w-q.right<=16 && innerHeight-q.bottom>=8 && innerHeight-q.bottom<=16 && q.height<=40 && !!document.elementFromPoint(q.left+q.width/2,q.top+q.height/2)?.closest('#zoomCtl')})()`;
  const panelAt = `(()=>{const f=document.querySelector('#pnFold'),d=f.getBoundingClientRect(),p=document.querySelector('#panel'),t=p.getBoundingClientRect(),b=document.querySelector('#back').getBoundingClientRect(),s=document.querySelector('#stage').getBoundingClientRect(),w=document.documentElement.clientWidth;return Math.abs(d.left-8)<=1 && Math.abs(d.top-8)<=1 && Math.abs(d.width-200)<=1 && Math.abs(innerHeight-d.bottom-8)<=1 && b.left>=d.left && b.right<=d.right && b.top>=d.top && b.bottom<=d.top+48 && s.left>=d.right && Math.abs((t.left+t.right)/2-(d.right+w)/2)<=1 && t.top>=0 && t.bottom<=48 && t.bottom<=s.top && t.left>=d.right && document.elementFromPoint(t.left+t.width/2,t.top+t.height/2)?.closest('#panel') && [...p.children].every(c=>{const r=c.getBoundingClientRect();return c===f||!r.width||(r.left>=t.left&&r.right<=t.right&&r.top>=t.top&&r.bottom<=t.bottom)})})()`;
  const dockClear = `(()=>{const d=document.querySelector('#panel').getBoundingClientRect(),z=document.querySelector('#zoomCtl').getBoundingClientRect(),s=document.querySelector('#stage').getBoundingClientRect();return d.bottom<=s.top && (s.right+12<=z.left||s.bottom+12<=z.top)})()`;
  await check(`${dockAt} && ${zoomAt} && !document.querySelector('#pnSum').hidden && document.querySelector('#devCtl').hidden && !document.querySelector('#pnSl').hidden && [...document.querySelectorAll('#pnSl [data-jump]')].filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>b.dataset.jump).join()==='original' && ${dockClear}`, "독은 머리 줄 · 확대는 오른쪽 아래 캡슐 · @Preview 는 슬라이더와 점프 버튼이 있고 @Preview 만 눌림 · 둘 다 그림을 가리지 않는다");
  await check(`document.querySelector('#bar').getBoundingClientRect().bottom+40>document.querySelector('#focusView').getBoundingClientRect().top`, "캡슐 줄 밑에 다른 줄이 없다");
  await check(`document.querySelector('#pnSum [data-part="name"]').textContent==='@Preview' && [...document.querySelectorAll('#pnPick [data-part="sizes"] [data-sel]')].map(b=>b.dataset.sel).join()==='original,size' && document.querySelector('#pnPick [data-sel="original"]').getAttribute('aria-checked')==='true' && document.querySelector('#pnSum').getAttribute('aria-expanded')==='false' && document.querySelector('#pnBody').inert && getComputedStyle(document.querySelector('#pnBody')).visibility==='hidden'`, "@Preview 면 메뉴 버튼은 @Preview · 메뉴 첫 구역은 @Preview 와 Size 두 줄 · @Preview 선택 · 메뉴는 닫혀 있다");
  await openMenu();
  await check(`document.querySelector('#pnSum').getAttribute('aria-expanded')==='true' && document.querySelector('#pnBody').getBoundingClientRect().top>=document.querySelector('#pnSum').getBoundingClientRect().bottom && document.querySelector('#pnBody').getBoundingClientRect().bottom<=innerHeight`, "메뉴는 독 아래로 창 안에 열린다");
  const alpha = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return 0; const p = m[1].split(/[ ,/]+/).filter(Boolean); return p.length > 3 ? +p[3] : 1; };
  const shadeOf = async selector => {
    const s = await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)}),s=getComputedStyle(el);return {hover:el.matches(':hover'),bg:s.backgroundColor,image:s.backgroundImage,shadow:s.boxShadow}})()`);
    const first = v => (v.match(/rgba?\([^)]+\)/g) || []).slice(0, 1);
    const layers = [s.bg, ...first(s.image), ...(s.shadow.includes("inset") ? first(s.shadow) : [])];
    return { hover: s.hover, bg: s.bg, a: 1 - layers.reduce((k, c) => k * (1 - alpha(c)), 1) };
  };
  const settled = (selector, hover) => until(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});return el.matches(':hover')===${hover} && el.getAnimations().length===0})()`);
  const hoverAt = async selector => {
    const at = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at }); await settled(selector, true);
    return shadeOf(selector);
  };
  const near = (a, b) => Math.abs(a - b) < 0.01;
  {
    const on = `#pnPick [data-sel][aria-checked="true"]`, off = `#pnPick [data-sel][aria-checked="false"]`;
    const onHover = await hoverAt(on), offHover = await hoverAt(off);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 }); await settled(on, false);
    const rest = await shadeOf(on), restAlpha = rest.a;
    const hover = alpha(await evaluate(tokenValue("background-color", "--state-hover")));
    assert(hover > 0, `호버 토큰을 읽었다: ${hover}`);
    assert(onHover.hover && offHover.hover && !rest.hover, "호버 이동이 칸에 닿고 떠난다");
    assert(near(restAlpha, 0), `고른 칸은 바탕이 없고 라디오 점이 말한다: ${restAlpha}`);
    assert(near(offHover.a, hover) && near(onHover.a, hover), `두 칸 호버는 --state-hover: ${offHover.a} · ${onHover.a} · ${hover}`);
    const dot = await evaluate(`(()=>{const c=s=>getComputedStyle(document.querySelector(s),'::before').backgroundImage;return {on:c(${JSON.stringify(on)}),off:c(${JSON.stringify(off)})}})()`);
    assert(dot.on.includes("radial-gradient") && dot.off === "none", "고른 칸만 라디오 점을 가진다");
    const dotSize = await evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(on)}),'::before').width`);
    assert.equal(dotSize, await evaluate(tokenValue("width", "--icon-xlarge")), "크기 · 기기 메뉴의 라디오 점은 32px 줄에 맞춘 md 크기다");
    const scroller = await evaluate(`(()=>{const b=getComputedStyle(document.querySelector('#pnBody')),p=getComputedStyle(document.querySelector('#pnPick'));return {body:b.overflowY,pick:p.overflowY,mask:p.maskImage||p.webkitMaskImage}})()`);
    assert(scroller.body === "hidden" && scroller.pick === "auto" && scroller.mask.includes("gradient"), `목록이 판 안에서 스크롤되고 끝이 흐려진다: ${JSON.stringify(scroller)}`);
    {
      const at = await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(off)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...at }); await settled(off, true);
      await send("Input.dispatchMouseEvent", { type: "mousePressed", ...at, button: "left", clickCount: 1 });
      const pressed = await shadeOf(off), pressedToken = alpha(await evaluate(tokenValue("background-color", "--state-pressed")));
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1, buttons: 1 });
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 1, y: 1, button: "left", clickCount: 1 });
      assert(near(pressed.a, pressedToken), `누르는 동안 줄은 --state-pressed 바탕이다: ${pressed.a} · ${pressedToken}`);
      await openMenu();
    }
    console.log(`통과 ${++checked}: 고른 칸은 라디오 점으로 보이고 두 칸 모두 호버에 반응한다(호버 ${onHover.a.toFixed(3)})`);
  }
  // 기기 묶음은 제품 라인(label 첫 단어)이고, 칸 이름은 그 묶음 이름을 되풀이하지 않는다 — 전체 이름은 툴팁이다.
  await check(`(()=>{let g=null,ok=true;const seen=new Set();for(const el of document.querySelectorAll('#pnPick [data-part="devices"] :is([data-part="family"],[data-sel])')){if(el.matches('[data-part="family"]')){g=el.textContent;ok&&=!seen.has(g);seen.add(g)}else ok&&=!!g&&el.dataset.tip.startsWith(g+' ')&&!el.querySelector('[data-part="name"]').textContent.startsWith(g)}return ok&&[...seen].join()==='Galaxy,Pixel,iPhone'})()`, "기기 메뉴는 Galaxy · Pixel · iPhone 묶음 · 칸 이름에 묶음 이름이 없다");
  await evaluate(`window.__signals={busy:0,liveOff:0};new MutationObserver(()=>{if(document.querySelector('#bar').classList.contains('busy'))__signals.busy++;if(!document.querySelector('#stage').classList.contains('live'))__signals.liveOff++}).observe(document.body,{subtree:true,attributes:true,attributeFilter:['class','data-state']})`);
  await evaluate(`window.__widths=[];window.__recordWidths=true;function record(){if(!__recordWidths)return;__widths.push(document.querySelector('#stage').offsetWidth);requestAnimationFrame(record)}requestAnimationFrame(record)`);
  await jump("360x800");
  await evaluate(`window.__recordWidths=false`);
  await check(`new Set(__widths).size>4`, "크기 틀이 중간 크기를 거쳐 모프");
  await check(`document.querySelector('#rlW').value==='360' && document.querySelector('#rlH').value==='800'`, "점프 치수와 실제 그림 도착");
  await check(`document.querySelector('#zoomPct').textContent===Math.round(document.querySelector('#stage').getBoundingClientRect().width/360*100)+'%'`, "배율 숫자는 그린 크기(1dp당 px)와 같다");
  await check(`__signals.busy===0 && __signals.liveOff===0`, "크기 변경 중 진행 표시와 LIVE 깜박임 없음");
  const sizeLabel = await t("panel.size");
  await check(`JSON.stringify(__store.st.focus.size)==='{"kind":"dp","key":"360x800","widthDp":360,"heightDp":800}' && [...document.querySelectorAll('#pnSl [data-jump]:not([data-jump="original"])')].every(b=>!b.hasAttribute('aria-pressed')) && document.querySelector('#pnSl [data-jump="original"]').getAttribute('aria-pressed')==='false' && document.querySelector('#pnSum [data-part="name"]').textContent===${JSON.stringify(sizeLabel)} && document.querySelector('#devCtl').hidden && !document.querySelector('#pnSl').hidden`, "360×800 을 누르면 그 크기 · 크기 버튼은 눌림 없는 일반 버튼 · 슬라이더 그대로");
  await evaluate(`window.__toOriginal={hidden:0,blur:0};window.__toOriginalRec=true;(function f(){if(!__toOriginalRec)return;if(document.querySelector('#stage').classList.contains('resize-hidden'))__toOriginal.hidden++;for(const e of document.querySelectorAll('#resizeScene .ly'))if(Number(e.style.opacity)>0){const m=/blur\\(([\\d.]+)px/.exec(e.style.filter);if(m)__toOriginal.blur=Math.max(__toOriginal.blur,Number(m[1]))}requestAnimationFrame(f)})()`);
  await click(`#pnSl [data-jump="original"]`);
  await until(`__store.st.focus.size?.kind==='dp' && __store.st.focus.size.key!=='360x800'`); await settledRuler(); await pause(300);
  await check(`(__toOriginalRec=false,__toOriginal.hidden===0 && __toOriginal.blur<1) && __store.st.focus.size.key===Math.round(Number(document.querySelector('#rlW').value))+'x'+Math.round(Number(document.querySelector('#rlH').value)) && [...document.querySelectorAll('#pnSl [data-jump]')].filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>b.dataset.jump).join()==='original' && document.querySelector('#pnSum [data-part="name"]').textContent==='@Preview' && document.querySelector('#pnPick [data-sel="original"]').getAttribute('aria-checked')==='true'`, "dp 에서 @Preview 를 누르면 원본 치수 dp 로 세션을 유지해 흐림 없이 바뀌고 @Preview 와 메뉴 선택 · 요약 버튼이 @Preview 다");
  await jump("360x800");
  const [sysUiLabel, sysUiOn, sysUiOff] = await Promise.all([t("systemUi.label"), t("systemUi.on"), t("systemUi.off")]);
  const [sysUiTipOn, sysUiTipOff] = await Promise.all([t("systemUi.now", { value: sysUiOn }), t("systemUi.now", { value: sysUiOff })]);
  const sysUi = `(b=>!!b && !b.querySelector('span') && b.getAttribute('aria-label')===${JSON.stringify(sysUiLabel)} && b.getAttribute('aria-pressed')===String(__store.st.focus.systemUi.shown) && b.dataset.tip.startsWith((__store.st.focus.systemUi.shown?${JSON.stringify(sysUiTipOn)}:${JSON.stringify(sysUiTipOff)})+'\\n') && !document.querySelector('#sysUiCtl').hidden)(document.querySelector('#sysUiBtn'))`;
  await check(sysUi, "비기기의 시스템 UI 토글은 아이콘만 · 켬끔은 눌린 모양 · 이름과 값은 툴팁 · aria-label");
  const sysWas = await evaluate(`__store.st.focus.systemUi.shown`);
  await click("#sysUiBtn"); await until(`__store.st.focus.systemUi.shown===${!sysWas} && !document.querySelector('#sysUiBtn').disabled`);
  await check(sysUi, "시스템 UI 를 누르면 눌린 모양과 툴팁이 함께 바뀐다");
  await click("#sysUiBtn"); await until(`__store.st.focus.systemUi.shown===${sysWas} && !document.querySelector('#sysUiBtn').disabled`);
  await evaluate(`window.__sizeAsks=0;{const f=window.fetch;window.fetch=(u,o)=>{if(JSON.parse(o?.body||'{}').path==='/viewer/resize')__sizeAsks++;return f(u,o)}}`);
  await choose("size"); await pause(300);
  await check(`__sizeAsks===0 && __store.st.focus.size?.key==='360x800' && document.querySelector('#pnPick [data-sel="size"]').getAttribute('aria-checked')==='true' && document.querySelector('#ruler').classList.contains('dp')`, "기기가 아니면 크기 칸을 눌러도 요청 없이 그대로");
  await click("#rlW"); await evaluate(`document.querySelector('#rlW').value='500'`); await key("Enter");
  await untilOperable(until, `__store.st.focus.size?.widthDp===500`);
  await check(`document.querySelector('#ruler').classList.contains('dp') && document.querySelector('#pnPick [aria-checked="true"]')?.dataset.sel==='size' && [...document.querySelectorAll('#pnSl [data-jump]')].filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>b.dataset.jump).join()===''`, "치수 입력으로 dp 크기 · 고른 칸은 크기 · 점프 버튼은 하나도 안 눌림");
  await click("#rlW"); await evaluate(`document.querySelector('#rlW').value='777'`); await key("Escape"); await pause(100);
  await check(`__store.st.focus.size.widthDp===500 && document.querySelector('#rlW').value==='500' && __store.st.screen==='focus'`, "Escape는 입력만 취소");
  await click("#rlW"); await evaluate(`document.querySelector('#rlW').value='360'`); await key("Enter");
  await untilOperable(until, `__store.st.focus.size?.widthDp===360`);
  await check(`__store.st.focus.size.key==='360x800' && [...document.querySelectorAll('#pnSl [data-jump]:not([data-jump="original"])')].every(b=>!b.hasAttribute('aria-pressed'))`, "점프 값과 같은 치수를 입력해도 크기 버튼은 눌리지 않는다");
  await click("#rlH"); await until(`__store.st.focus.size?.key==='360x800' && document.activeElement===document.querySelector('#rlH')`);
  await check(`document.querySelector('#resizeScene').classList.contains('at-rest') && ![...document.querySelectorAll('#resizeScene .ly')].some(e=>Number(e.style.opacity)>0 && /blur\\([1-9]/.test(e.style.filter))`, "같은 크기에서 숫자를 눌러도 전환 · 흐림 없이");
  await evaluate(`document.querySelector('#rlH').value='999'`);
  await jump("673x841"); await pause(300);
  await check(`__store.st.focus.size.key==='673x841' && document.querySelector('#rlW').value==='673' && document.querySelector('#rlH').value==='841' && [...document.querySelectorAll('#pnSl [data-jump]:not([data-jump="original"])')].every(b=>!b.hasAttribute('aria-pressed'))`, "고치던 숫자는 버리고 누른 점프 크기로");
  await pick("fold8", "device==='fold8'");
  await until(`__store.st.focus.postures.filter(p=>p.size.device==='fold8').length===5`);
  await check(`!document.querySelector('#dcFold').hidden && document.querySelector('#rlW').value==='933'`, "Fold8 펼침과 자세 캐시");
  await until(`__store.st.focus.postures.some(p=>p.size.kind==='original')`, 20_000);
  await evaluate(`window.__devOriginal={blur:0};window.__devOriginalRec=true;(function f(){if(!__devOriginalRec)return;for(const e of document.querySelectorAll('#resizeScene .ly'))if(Number(e.style.opacity)>0){const m=/blur\\(([\\d.]+)px/.exec(e.style.filter);if(m)__devOriginal.blur=Math.max(__devOriginal.blur,Number(m[1]))}requestAnimationFrame(f)})()`);
  await choose("original");
  await untilOperable(until, `(__store.st.focus.size?.key??'original')==='original'`);
  await check(`(__devOriginalRec=false,__devOriginal.blur<=8) && !__store.st.focus.size && document.querySelector('#pnSum [data-part="name"]').textContent==='@Preview' && document.querySelector('#pnPick [data-sel="original"]').getAttribute('aria-checked')==='true'`, "기기에서 메뉴의 @Preview 를 누르면 dp 를 거치지 않고 원래 크기로 곧장 가며 미리 그린 원본 그림으로 바꿔 흐림이 8px 를 넘지 않는다");
  await pick("fold8", "device==='fold8'");
  await choose("size");
  await untilOperable(until, `__store.st.focus.size?.key==='933x704'`);
  await check(`__store.st.focus.size?.kind==='dp' && document.querySelector('#pnPick [aria-checked="true"]')?.dataset.sel==='size' && document.querySelector('#pnSum [data-part="name"]').textContent===${JSON.stringify(sizeLabel)} && !document.querySelector('#pnSl').hidden`, "기기에서 메뉴의 Size 칸을 누르면 기존처럼 기기 치수 dp 로 넘어간다");
  await pick("fold8", "device==='fold8'");
  await until(`__store.st.focus.postures.filter(p=>p.size.device==='fold8').length===5`);
  await check(`document.querySelector('#ruler').classList.contains('device') && !document.querySelector('#rlW').readOnly && document.querySelector('#pnPick [data-sel="fold8"]').dataset.tip==='Galaxy Z Fold8 · 933×704'`, "기기 치수도 누를 수 있고 기기 칸 툴팁은 전체 이름 · 치수");
  await evaluate(`document.querySelector('#rlW').focus()`); await pause(300);
  await check(`__store.st.focus.size?.device==='fold8' && !document.querySelector('#devCtl').hidden`, "Tab 으로 숫자에 초점만 와서는 기기를 잃지 않는다");
  await evaluate(`document.querySelector('#rlW').blur()`);
  await check(`!document.querySelector('#sysUiBtn') && !document.querySelector('#sysUiCtl').hidden && document.querySelector('#insetBtn')?.getAttribute('aria-pressed')==='false' && document.querySelector('#insetOverlay').hidden && !!__store.st.focus.deviceInsets?.evidence && __store.st.focus.systemUi.shown`, "기기는 독에 시스템 UI 켬끔 대신 인셋 영역 보기(처음엔 꺼짐) · 시스템 UI 상시 표시");
  await click("#insetBtn");
  await check(`document.querySelector('#insetBtn').getAttribute('aria-pressed')==='true' && !document.querySelector('#insetOverlay').hidden && !document.querySelector('#insetMarks').hidden && !document.querySelector('#ruler').hidden && ${dockAt}`, "인셋 영역 보기를 켜면 띠 · 몸체 밖 표지 · 치수 눈금, 독은 제자리");
  await check(`!('choice' in __store.st.focus.deviceInsets) && !('applied' in __store.st.focus.deviceInsets) && !('supported' in __store.st.focus.deviceInsets) && __store.st.focus.deviceInsets.values.statusBars.top>0`, "켬끔 필드 없이 인셋을 늘 전달");
  await orient('portrait');
  await beginFoldProbe();
  await click("#dcFold");
  await until(`!document.querySelector('#rig').hidden`);
  await evaluate(`document.querySelector('#zoomInBtn').click()`);
  await check(`!document.querySelector('#rig').hidden && document.querySelector('#zoomFitBtn').tabIndex===0 && document.querySelector('#zoomFitBtn').getAttribute('aria-hidden')!=='true'`, "접는 중 확대해도 맞춤 단추에 바로 초점을 옮길 수 있다");
  await evaluate(`document.querySelector('#zoomFitBtn').click()`);
  await untilOperable(until, `__store.st.focus.size.folded`);
  await endFoldProbe("Fold8 portrait");
  // 장면이 쉬어도 치수 숫자는 잠시 굴러간다 — 다 굴러간 값을 읽는다
  await until(`document.querySelector('#rlW').value==='751' && document.querySelector('#rlH').value==='475'`);
  await check(`__store.st.focus.size.orientation==='landscape-right' && document.querySelector('#rlW').value==='751' && document.querySelector('#rlH').value==='475'`, "펼친 세로를 접으면 손에 든 회전을 이어 커버 가로 오른쪽 · 치수 갱신");
  const unfoldLabel = await t("posture.unfold");
  await check(`document.querySelector('#dcFold').dataset.folded==='true' && document.querySelector('#dcFold').getAttribute('aria-label')===${JSON.stringify(unfoldLabel)} && document.querySelector('#dcFold').dataset.tip===${JSON.stringify(unfoldLabel)} && document.querySelector('#dcFold [data-part="unfold"]').getBoundingClientRect().width>0 && document.querySelector('#dcFold [data-part="fold"]').closest('svg').getBoundingClientRect().width===0 && document.querySelector('#dcFold').getBoundingClientRect().width===document.querySelector('#dcHinge').getBoundingClientRect().width`, "접은 기기의 접기 버튼은 펼치기 그림과 이름");
  await check(`document.querySelector('#pnSum [data-part="name"]').textContent==='Fold8' && !!document.querySelector('#pnSum [data-part="silhouette"]') && !document.querySelector('#devCtl').hidden && document.querySelector('#panel').contains(document.querySelector('#devCtl')) && document.querySelector('#pnSl').hidden && [...document.querySelectorAll('#devCtl .tb-btn')].every(b=>b.innerText.trim()==='' && b.getAttribute('aria-label')) && ${dockAt} && ${dockClear}`, "기기면 독 가운데에 아이콘만인 자세 버튼(이름은 aria-label) · 메뉴 버튼은 윤곽과 이름 · 기기를 가리지 않는다");
  await orient('landscape-left');
  await until(`document.querySelector('#rlW').value==='751' && document.querySelector('#rlH').value==='475'`);
  await check(`document.querySelector('#rlW').value==='751' && document.querySelector('#rlH').value==='475'`, "접은 기기의 가로 돌리기");
  {
    const turned = await evaluate(`__store.st.focus.postures.find(p=>p.size.device==='fold8'&&p.size.folded&&p.size.orientation==='portrait')?.imageUrl`);
    assert(turned, "Fold8 커버 세로 자세 그림");
    const nextImage = new URL(turned, viewer);
    nextImage.searchParams.set('rotation-reload', '1');
    const refreshed = nextImage.pathname + nextImage.search;
    await evaluate(`Promise.all(${JSON.stringify([turned, refreshed])}.map(async url => {
      const image = new Image();
      image.src = await __picture(url);
      return image.decode();
    }))`);
    const turnedSrc = await evaluate(`__picture(${JSON.stringify(turned)})`);
    const replayFocus = mutate => `(() => {
      const state = structuredClone(__store.st);
      state.version++;
      (${mutate})(state.focus);
      __events.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'state', state }) }));
    })()`;
    const replaceDuringSpin = async imageUrl => {
      await evaluate(`window.__stable=structuredClone(__store.st);window.__replaying=true`);
      await evaluate(replayFocus(`f=>{f.imageUrl+='&r=1';f.postures=[]}`));
      await evaluate(replayFocus(`f=>{f.size=__stable.focus.postures.find(p=>p.size.device==='fold8'&&p.size.folded&&p.size.orientation==='portrait').size}`));
      const spinning = await evaluate(`new Promise(resolve => {
        const shot = document.querySelector('#shot');
        const deadline = performance.now() + 3000;
        const replace = () => {
          if (shot.dataset.still === ${JSON.stringify(turnedSrc)} && document.querySelector('#ua').style.transform.includes('rotate')) {
            ${replayFocus(`f => { f.imageUrl = ${JSON.stringify(imageUrl)}; }`)};
            resolve(true);
          } else if (performance.now() < deadline) {
            requestAnimationFrame(replace);
          } else {
            resolve(false);
          }
        };
        ${replayFocus(`f => { f.imageUrl = ${JSON.stringify(turned)}; }`)};
        replace();
      })`);
      assert(spinning, "첫 그림이 도착한 뒤 회전 중에 같은 크기 주소를 재생");
      await untilOperable(until, undefined, 5_000);
    };
    const restoreServerState = async () => {
      await evaluate(`{const back=structuredClone(__stable);back.version=__store.st.version+1;__events.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type:'state',state:back})}));__store.st.version=__stable.version;window.__replaying=false}`);
      await untilOperable(until, `__store.st.focus.size.orientation==='landscape-left'`);
    };

    // 읽을 수 없는 주소를 보내도 앞서 도착한 그림으로 회전을 끝낼 수 있어야 한다.
    await replaceDuringSpin('/missing-rotation-image.png');
    console.log(`통과 ${++checked}: 돌리는 중 같은 크기 그림 주소가 바뀌어도 회전이 끝나고 장면이 쉰다`);
    await restoreServerState();

    await replaceDuringSpin(refreshed);
    await check(`__picture(${JSON.stringify(refreshed)}).then(src => document.querySelector('#ua .l0').src === src)`, "회전이 끝난 장면에 같은 크기의 새 그림을 다시 넘긴다");
    await restoreServerState();
  }
  const [hingeLabel, hingeHide, hingeShow] = await Promise.all([t("posture.hinge"), t("posture.hinge.hide"), t("posture.hinge.show")]);
  await check(`document.querySelector('#dcHinge').getAttribute('aria-pressed')==='true' && document.querySelector('#dcHinge').dataset.tip===${JSON.stringify(hingeHide)} && document.querySelector('#dcHinge').getAttribute('aria-label')===${JSON.stringify(hingeLabel)}`, "힌지 선은 켜지면 눌린 모양 · 툴팁은 할 동작");
  {
    const hinge = '#dcHinge';
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 }); await settled(hinge, false);
    const rest = await shadeOf(hinge);
    const hovered = await hoverAt(hinge);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 }); await settled(hinge, false);
    const base = alpha(await evaluate(tokenValue("background-color", "--primary-container")));
    const hover = alpha(await evaluate(tokenValue("background-color", "--state-hover")));
    const expected = 1 - (1 - base) * (1 - hover);
    assert(hovered.hover && !rest.hover && near(rest.a, base) && near(hovered.a, expected) && hovered.a > rest.a && hovered.bg === rest.bg,
      `눌린 독 토글 호버는 고름 바탕 위에 --state-hover 겹이다: rest=${rest.a} hover=${hovered.a} expected=${expected}`);
    console.log(`통과 ${++checked}: 눌린 독 토글은 고름 바탕을 유지한 채 호버에 진해진다(${rest.a.toFixed(3)} → ${hovered.a.toFixed(3)})`);
  }
  await click("#dcHinge"); await check(`document.querySelector('#dcHinge').getAttribute('aria-pressed')==='false' && document.querySelector('#dcHinge').dataset.tip===${JSON.stringify(hingeShow)}`, "힌지 선 전환");
  await click("#rlH"); await until(`!__store.st.focus.size?.device && __store.st.focus.size?.widthDp===751 && __store.st.focus.size?.heightDp===475 && document.activeElement===document.querySelector('#rlH')`);
  await check(`document.querySelector('#pnPick [aria-checked="true"]')?.dataset.sel==='size' && document.querySelector('#devCtl').hidden && !document.querySelector('#pnSl').hidden`, "기기에서 숫자를 누르면 그 크기로 dp · 자세 칸은 걷히고 슬라이더가 온다");
  await check(`!!document.querySelector('#sysUiBtn') && !document.querySelector('#insetBtn') && document.querySelector('#insetOverlay').hidden && document.querySelector('#insetMarks').hidden`, "비기기 크기는 시스템 UI 토글 그대로 · 인셋 오버레이는 켜 둔 채여도 숨는다");
  await evaluate(`document.querySelector('#rlH').value='500'`); await key("Enter");
  await untilOperable(until, `__store.st.focus.size?.widthDp===751 && __store.st.focus.size?.heightDp===500`);
  await check(`document.querySelector('#rlH').value==='500' && document.querySelector('#pnPick [data-sel="size"] [data-part="size"]').textContent==='751×500'`, "기기에서 들어간 dp 숫자를 바로 고친다");
  await check(`!document.querySelector('#pnSl').hidden && document.querySelector('#pnSl [data-axis="w"] b').textContent==='751' && document.querySelector('#pnSl [data-axis="h"] [role="slider"]').getAttribute('aria-valuenow')==='500'`, "기기가 아니면 폭 · 높이 슬라이더와 지금 값");
  await evaluate(`window.__resizes=0;const __f=window.fetch;window.fetch=(u,o)=>{if(JSON.parse(o?.body||'{}').path==='/viewer/resize')__resizes++;return __f(u,o)}`);
  const trackAt = async (axis, v) => evaluate(`(()=>{const r=document.querySelector('#pnSl [data-axis="${axis}"] [data-part="track"]').getBoundingClientRect();return {x:r.left+(${v}-240)/1360*r.width,y:r.top+r.height/2}})()`);
  const w0 = await evaluate(`document.querySelector('#ua .stage').offsetWidth`);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", ...(await trackAt("w", 751)), button: "left", buttons: 1, clickCount: 1 });
  for (const v of [800, 900, 1000, 1100, 1200]) { await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...(await trackAt("w", v)), button: "left", buttons: 1 }); await pause(60); }
  await pause(200);
  await check(`__resizes>0 && Math.abs(Number(document.querySelector('#rlW').value)-1200)<=2 && document.querySelector('#ua .stage').offsetWidth>${w0} && !document.querySelector('#resizeScene').classList.contains('at-rest') && !document.querySelector('#stage').classList.contains('resize-hidden') && ![...document.querySelectorAll('#ua .ly')].some(e=>Number(e.style.opacity)>0 && /blur\\([1-9]/.test(e.style.filter))`, "끌다 멈추면 크기를 보내고 틀 · 숫자 · 라이브 그림이 따라온다(흐림 없음)");
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...(await trackAt("w", 1200)), button: "left", buttons: 0, clickCount: 1 });
  await untilOperable(until, `Math.abs(__store.st.focus.size?.widthDp-1200)<=2 && __store.st.focus.size?.heightDp===500`);
  await pause(300);
  await check(`__resizes<=6 && document.querySelector('#rlW').value===String(__store.st.focus.size.widthDp)`, "멈출 때 보낸 요청은 크기마다 하나를 넘지 않고 놓으면 그 크기로 정착한다");
  await evaluate(`window.__resizes=0;document.querySelector('#pnSl [data-axis="h"] [role="slider"]').focus()`);
  for (let i = 0; i < 3; i++) await key("ArrowRight");
  for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: "ArrowUp", code: "ArrowUp", modifiers: 8 });
  await pause(100);
  await check(`__resizes>0 && document.querySelector('#rlH').value==='513' && document.querySelector('#pnSl [data-axis="h"] b').textContent==='513'`, "방향키 1dp · Shift 10dp — 누를 때마다 바로 보낸다");
  await untilOperable(until, `__store.st.focus.size?.heightDp===513`);
  await key("End");
  await untilOperable(until, `__store.st.focus.size?.heightDp===1600`);
  await key("Home");
  await untilOperable(until, `__store.st.focus.size?.heightDp===240`); await pause(300);
  await check(`document.querySelector('#pnSl [data-axis="h"] [role="slider"]').getAttribute('aria-valuenow')==='240'`, "Home · End 는 240 · 1600");
  await evaluate(`document.querySelector('#pnSl [data-axis="h"] [role="slider"]').blur()`);
  const gripAt = async (dx = 0, dy = 0) => evaluate(`(()=>{const r=document.querySelector('#rlGrip').getBoundingClientRect();return {x:r.left+r.width/2+${dx},y:r.top+r.height/2+${dy}}})()`);
  await check(`getComputedStyle(document.querySelector('#rlGrip')).display!=='none'`, "dp 크기에는 오른쪽 아래 손잡이가 있다");
  const gripFrom = await gripAt(), gripW = await evaluate(`__store.st.focus.size.widthDp`), gripH = await evaluate(`__store.st.focus.size.heightDp`);
  await evaluate(`window.__resizes=0`);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", ...gripFrom, button: "left", buttons: 1, clickCount: 1 });
  await evaluate(`document.querySelector('#rlGrip').dispatchEvent(new PointerEvent('pointerdown',{pointerId:99,pointerType:'touch',button:0,bubbles:true}))`);
  for (let i = 1; i <= 5; i++) { await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: gripFrom.x - 12 * i, y: gripFrom.y + 16 * i, button: "left", buttons: 1 }); await pause(80); }
  await until(`__store.st.focus.size.heightDp>${gripH} && __store.st.focus.size.widthDp<${gripW}`);
  await check(`__resizes>0 && Number(document.querySelector('#rlH').value)>${gripH} && Number(document.querySelector('#rlW').value)<${gripW} && !document.querySelector('#stage').classList.contains('resize-hidden')`, "손잡이를 끌다 멈추면 크기가 서버까지 가고 라이브 그림이 그대로 보인다");
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: gripFrom.x - 60, y: gripFrom.y + 80, button: "left", buttons: 0, clickCount: 1 });
  await untilOperable(until, `(()=>{
    const {widthDp,heightDp}=__store.st.focus.size, shot=document.querySelector('#shot');
    const {fullW,fullH}=shot.dataset;
    return String(widthDp)===document.querySelector('#rlW').value && String(heightDp)===document.querySelector('#rlH').value
      && !document.querySelector('#stage').classList.contains('pinned') && shot.naturalWidth>0
      && Math.abs(shot.naturalHeight-shot.naturalWidth*Number(fullH)/Number(fullW))<=1;
  })()`);
  await check(`__store.st.focus.size.kind!=='device' && document.querySelector('#pnPick [aria-checked="true"]')?.dataset.sel==='size'`, "손잡이를 놓으면 dp 크기로 정착한다");
  await check(`__store.st.focus.inPlace===true`, "정해진 dp 크기에서는 세션 유지로 바꿀 수 있다고 싣는다");
  const fastFrom = await gripAt();
  await evaluate(`(()=>{
    window.__asked=[]; window.__moves=[]; window.__shots=[]; window.__sampling=true;
    const fetchBefore=window.fetch;
    window.fetch=(url,options)=>{
      if(JSON.parse(options?.body||'{}').path==='/viewer/resize') {
        const [width]=String(JSON.parse(options.body).body.size).split('x');
        __asked.push({w:Number(width),t:performance.now()});
      }
      return fetchBefore(url,options);
    };
    addEventListener('pointermove',()=>__moves.push(performance.now()),true);
    const shot=document.querySelector('#shot'), stage=document.querySelector('#stage');
    const tick=()=>{
      if(!__sampling) return;
      setTimeout(()=>{
        const {width:w,height:h}=shot.getBoundingClientRect();
        __shots.push({w,h,stage:stage.getBoundingClientRect().width,nw:shot.naturalWidth,nh:shot.naturalHeight,
          asked:__asked.length,moved:__moves.length>0});
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  })()`);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", ...fastFrom, button: "left", buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 12; i++) { await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: fastFrom.x - 5 * i, y: fastFrom.y, button: "left", buttons: 1 }); await pause(16); }
  await until(`__store.st.focus.size.widthDp===Number(document.querySelector('#rlW').value)`);
  await check(`__moves.length>=10 && __asked.length>0 && __asked.every(a=>{const m=__moves.filter(t=>t<=a.t).at(-1);return m===undefined||a.t-m>=40})`, "움직이는 동안에는 크기를 요청하지 않는다");
  await check(`(()=>{const moving=__shots.filter(s=>s.moved&&s.asked===0);return moving.length>=3 && new Set(moving.map(s=>Math.round(s.stage))).size>=3 && new Set(moving.map(s=>Math.round(s.w))).size===1})()`, "끄는 동안 틀만 움직이고 그림의 화면 크기는 그대로다");
  await check(`[...document.querySelectorAll('#ua .stage > img')].every(i=>getComputedStyle(i).visibility==='hidden') && !document.querySelector('#stage').classList.contains('resize-hidden')`, "쥐고 있는 동안 장면의 정지 그림이 라이브 그림을 덮지 않는다");
  await check(`__asked.at(-1).w===Number(document.querySelector('#rlW').value) && !!document.querySelector('#resizeScene:not(.at-rest)')`, "쥔 채 멈추면 손 위치의 크기를 요청한다");
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: fastFrom.x - 60, y: fastFrom.y, button: "left", buttons: 0, clickCount: 1 });
  await untilOperable(until, `String(__store.st.focus.size.widthDp)===document.querySelector('#rlW').value`);
  await check(`__asked.at(-1).w===__store.st.focus.size.widthDp`, "놓으면 손잡이 위치의 크기 그대로 남는다");
  await pause(400);
  await check(`(()=>{__sampling=false;const seen=__shots.filter(s=>s.nw&&s.nh&&s.w&&s.h);return seen.length>=10 && seen.every(s=>Math.abs(s.w/s.h-s.nw/s.nh)<.02) && !document.querySelector('#stage').classList.contains('pinned')})()`, "새 그림이 오기 전에 옛 그림을 늘리지 않고 온 뒤에는 틀에 맞춘다");
  await evaluate(`window.__hidden=0;window.__watch=setInterval(()=>{if(document.querySelector('#stage').classList.contains('resize-hidden'))__hidden++},16)`);
  await jump("360x800");
  await pause(300);
  await check(`(clearInterval(__watch),__hidden===0)`, "세션 유지로 점프하면 무대를 숨기지 않고 라이브 그림이 그대로 따라온다");
  // 요청이 실패하면 끌던 틀과 숫자가 지금 크기로 돌아온다
  await evaluate(`window.__realFetch=window.fetch;window.fetch=(u,o)=>JSON.parse(o?.body||'{}').path==='/viewer/resize'?Promise.resolve(new Response('',{status:500})):__realFetch(u,o)`);
  const wNow = await evaluate(`__store.st.focus.size.widthDp`);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", ...(await trackAt("w", wNow)), button: "left", buttons: 1, clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...(await trackAt("w", 700)), button: "left", buttons: 1 }); await pause(100);
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...(await trackAt("w", 700)), button: "left", buttons: 0, clickCount: 1 });
  await untilOperable(until);
  await check(`document.querySelector('#rlW').value===String(${wNow}) && document.querySelector('#pnSl [data-axis="w"] b').textContent===String(${wNow})`, "요청이 실패하면 틀 · 숫자 · 슬라이더가 지금 크기로 돌아온다");
  await evaluate(`window.fetch=__realFetch;document.activeElement.blur()`);
  await pick("duo", "device==='duo'");
  await check(`document.querySelector('#insetBtn')?.getAttribute('aria-pressed')==='true' && !document.querySelector('#insetOverlay').hidden`, "비기기 크기를 거쳐 기기로 돌아오면 인셋 영역 보기가 켜진 그대로");
  await check(`document.querySelector('#pnSl').hidden && __store.st.focus.size.widthPx===2853 && __store.st.focus.size.heightPx===2007 && document.querySelector('#rlW').value==='951' && document.querySelector('#rlH').value==='669'`, "Duo 펼침은 공개 해상도와 같은 951×669dp");
  await until(`__store.st.focus.postures.filter(p=>p.size.device==='duo').length===5`);
  await beginFoldProbe();
  await click("#dcFold");
  await untilOperable(until, `__store.st.focus.size.folded`);
  await endFoldProbe('Duo landscape-left');
  await until(`document.querySelector('#rlW').value==='466'`);
  await check(`__store.st.focus.size.orientation==='portrait' && document.querySelector('#rlH').value==='678'`, "Duo 펼친 가로(기본)를 접으면 커버 세로");
  {
    await evaluate(`window.__touches=[];(f=>{window.fetch=(u,o)=>{if(JSON.parse(o?.body||'{}').path==='/viewer/touch')__touches.push(JSON.parse(o.body).body.type);return f(u,o)}})(window.fetch.bind(window))`);
    await evaluate(`{
      const frame = window.requestAnimationFrame;
      let first;
      window.requestAnimationFrame = callback => frame.call(window, time => {
        if (__store.st.focus?.size?.device === 's26') first ??= time;
        callback(first === undefined ? time : Math.min(time, first + 100));
      });
      window.__resumeDeviceMotion = () => { window.requestAnimationFrame = frame; };
    }`);
    try {
      await choose("s26");
      await until(`__store.st.focus.size?.device==='s26' && document.querySelector('#stage').classList.contains('resize-hidden') && !document.querySelector('#resizeScene').classList.contains('await-live') && document.querySelector('#stage').classList.contains('resize-pressable')`);
      const at = await evaluate(`(()=>{const r=document.querySelector('#stage').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height*0.9}})()`);
      for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1 });
      await until(`__touches.join()==='press,release'`);
      await check(`!document.querySelector('#stage').classList.contains('resize-hidden')`, "새 기기 그림이 온 뒤 모프 중에 누르면 모프를 끝내고 그 누름이 앱에 간다");
    } finally {
      await evaluate('window.__resumeDeviceMotion(); delete window.__resumeDeviceMotion');
    }
    await settledRuler();
  }
  await check(`__store.st.focus.deviceInsets.posture.startsWith('s26') && __store.st.focus.deviceInsets.values.statusBars.top>0`, "기기 · 접기 · 원본과 dp 크기를 거쳐 돌아와도 인셋 전달");
  await orient('landscape-left');
  const cameraLeft = await evaluate(`document.querySelector('#ua .cam').getBoundingClientRect().left`);
  await orient('landscape-right');
  await check(`document.querySelector('#dcOrientMenu [aria-checked="true"]').dataset.orientation==='landscape-right' && __store.st.focus.size.insetProfile.measured.displayCutout.right===37`, "오른쪽 가로 메뉴와 응답 · 비대칭 프로필 일치");
  await check(`document.querySelector('#ua .cam').getBoundingClientRect().left>${cameraLeft}`, "반대 가로는 카메라도 반대편");
  {
    await click("#dcRot");
    await until(`document.querySelector('#dcRot').getAttribute('aria-expanded')==='true'`);
    await pause(250);
    const on = `#dcOrientMenu [aria-checked="true"]`, off = `#dcOrientMenu [aria-checked="false"]`;
    const onHover = await hoverAt(on), offHover = await hoverAt(off);
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1 }); await settled(on, false);
    const rest = await shadeOf(on);
    const hover = alpha(await evaluate(tokenValue("background-color", "--state-hover")));
    const dot = await evaluate(`(()=>{const c=s=>getComputedStyle(document.querySelector(s),'::before').backgroundImage;return {on:c(${JSON.stringify(on)}),off:c(${JSON.stringify(off)})}})()`);
    assert(onHover.hover && offHover.hover && !rest.hover && near(rest.a, 0) && near(onHover.a, hover) && near(offHover.a, hover) && dot.on.includes("radial-gradient") && dot.off === "none",
      `방향 메뉴 고른 칸은 라디오 점을 유지한 채 호버에 진해진다: rest=${rest.a} on=${onHover.a} off=${offHover.a} hover=${hover}`);
    await key("Escape");
    await until(`document.querySelector('#dcRot').getAttribute('aria-expanded')==='false'`);
    console.log(`통과 ${++checked}: 방향 메뉴 고른 칸은 라디오 점을 유지한 채 호버에 반응한다(${onHover.a.toFixed(3)})`);
  }
  const orientTip = async o => t("posture.orientation.tip", { orientation: await t(`posture.${o}`) });
  await check(`(b=>b.dataset.orientation==='landscape-right' && b.dataset.tip===${JSON.stringify(await orientTip("landscape-right"))} && getComputedStyle(b.querySelector('[data-part="turn"]')).rotate==='90deg')(document.querySelector('#dcRot'))`, "가로 오른쪽은 돌리기 그림이 반대로 눕는다");
  await evaluate(`document.querySelector('#dcRot').focus()`);
  await key('ArrowDown'); await key('Home');
  await check(`document.activeElement.dataset.orientation==='portrait'`, "방향 메뉴의 방향키와 Home");
  await key('Escape');
  await check(`document.activeElement.id==='dcRot' && __store.st.screen==='focus' && document.querySelector('#dcRot').getAttribute('aria-expanded')==='false'`, "Escape는 방향 메뉴만 닫고 버튼에 초점 복원");
  await check(`__store.st.focus.systemUi.shown && __store.st.focus.deviceInsets.values.displayCutout.right===37`, "오른쪽 가로에서도 인셋 전달과 바 표시");

  await check(`document.querySelector('#dcFold').hidden && document.querySelector('#dcHinge').hidden`, "일반 기기는 돌리기만 표시");
  await pick("ip17pm", "device==='ip17pm'");
  await check(`document.querySelector('#rlW').value==='440' && document.querySelector('#rlH').value==='956' && document.querySelector('#pnPick [data-sel="ip17pm"]').dataset.tip==='iPhone 17 Pro Max · 440×956'`, "새 기기도 패널에서 골라 스펙 크기로 그린다");
  await pick("tablet", "device==='tablet'");
  await check(`(b=>b.dataset.orientation==='landscape-left' && b.dataset.tip===${JSON.stringify(await orientTip("landscape-left"))} && b.getAttribute('aria-label')===b.dataset.tip && getComputedStyle(b.querySelector('[data-part="turn"]')).rotate==='-90deg' && getComputedStyle(b.querySelector('[data-part="chevron"]')).display!=='none')(document.querySelector('#dcRot')) && document.querySelector('#rlW').value==='1280'`, "원래 가로인 태블릿은 돌리기 그림이 가로 왼쪽으로 눕고 이름은 툴팁 · aria-label");
  await orient('portrait');
  await check(`(b=>b.dataset.orientation==='portrait' && b.dataset.tip===${JSON.stringify(await orientTip("portrait"))} && b.getAttribute('aria-label')===b.dataset.tip && getComputedStyle(b.querySelector('[data-part="turn"]')).rotate==='none' && getComputedStyle(b.querySelector('[data-part="chevron"]')).display!=='none')(document.querySelector('#dcRot')) && document.querySelector('#rlH').value==='1280'`, "세운 태블릿은 돌리기 그림이 서고 이름이 세로");
  await post("/viewer/resize", { size: "673x841" }); await until(`__store.st.focus.size?.key==='673x841'`); await settledRuler();
  await click("#zoomInBtn"); await pause(300);
  await check(`document.querySelector('#stage').getBoundingClientRect().width > document.querySelector('#stage').offsetWidth`, "그림과 몸체 함께 확대");
  await evaluate(`fetch(__store.st.focus.treeUrl).then(r=>r.json()).then(d=>{const walk=ns=>{for(const n of ns){if(n.name==='Text' && n.fileName==='FilterScreen.kt'&&n.lineNumber===57)return n;const child=walk(n.children||[]);if(child)return child}};window.__pointNode=walk(d.composeViewInfo)})`);
  const at = await evaluate(`(()=>{const n=__pointNode.bounds,r=document.querySelector('#shot').getBoundingClientRect(),k=r.width/Number(document.querySelector('#shot').dataset.fullW);return{x:r.x+(n[0]+n[2])/2*k,y:r.y+(n[1]+n[3])/2*k}})()`);
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1, modifiers: 1 });
  await until(`!document.querySelector('#pickBox').hidden && __store.st.selection?.line===57`);
  await check(`(()=>{const b=document.querySelector('#pickBox').getBoundingClientRect(),r=document.querySelector('#shot').getBoundingClientRect(),n=__pointNode.bounds,k=r.width/Number(document.querySelector('#shot').dataset.fullW);return Math.abs(b.x-(r.x+n[0]*k))<2 && Math.abs(b.y-(r.y+n[1]*k))<2 && Math.abs(b.width-(n[2]-n[0])*k)<2})()`, "확대한 그림에서 가리킨 박스 좌표 일치");
  await check(`!document.querySelector('#zoomCtl').hasAttribute('data-at-fit') && ${zoomAt} && ${dockAt} && !!document.elementFromPoint(...(r=>[r.x+r.width/2,r.y+r.height/2])(document.querySelector('#zoomInBtn').getBoundingClientRect()))?.closest('#zoomCtl')`, "확대는 오른쪽 아래 캡슐 · 확대한 그림 위에 뜬다 · 확대 중 맞춤 단추");
  await click("#zoomFitBtn"); await pause(300);
  await check(`document.querySelector('#zoomCtl').hasAttribute('data-at-fit') && document.querySelector('#zoomPct').textContent!=='' && document.querySelector('#zoomFitBtn').getBoundingClientRect().width<1`, "맞춤 단추로 처음 화면 · 단추는 접힌다");
  // 레터박스 — 틀(#stage)을 그림보다 30% 넓게 늘여 비율을 어긋나게 한다. 그림은 늘지 않고 왼쪽 위에 붙고, 가리키기는 두 축 중 작은(높이) 배율을 쓴다 — 폭 배율만 쓰면 상자가 어긋난다.
  // 장면은 가리킨 카드가 뜰 때도 틀의 인라인 크기를 다시 잡으므로 !important 규칙으로 붙들어 둔다.
  await evaluate(`(s=>{const st=document.createElement('style');st.id='lbTest';st.textContent='#stage{width:'+s.offsetWidth*1.3+'px !important}';document.head.append(st)})(document.querySelector('#stage'))`);
  await pause(100);
  const fitK = `(()=>{const i=document.querySelector('#shot'),r=i.getBoundingClientRect();return Math.min(r.width/Number(i.dataset.fullW),r.height/Number(i.dataset.fullH))})()`;
  await check(`(i=>{const c=getComputedStyle(i),r=i.getBoundingClientRect(),k=${fitK};return c.objectFit==='contain' && c.objectPosition==='0px 0px' && r.width/r.height>Number(i.dataset.fullW)/Number(i.dataset.fullH)*1.2 && Math.abs(Number(i.dataset.fullH)*k-r.height)<1 && Number(i.dataset.fullW)*k<r.width-10})(document.querySelector('#shot'))`, "틀과 비율이 다른 그림은 늘지 않고 왼쪽 위에 붙어 오른쪽에 여백");
  const lbAt = await evaluate(`(()=>{const n=__pointNode.bounds,r=document.querySelector('#shot').getBoundingClientRect(),k=${fitK};return{x:r.x+(n[0]+n[2])/2*k,y:r.y+(n[1]+n[3])/2*k}})()`);
  await evaluate(`document.querySelector('.pc-float .pc-close').click()`);
  await until(`!document.querySelector('.pc-float') && document.querySelector('#pickBox').hidden && document.elementFromPoint(${lbAt.x},${lbAt.y})?.id==='shot'`);
  for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...lbAt, button: "left", clickCount: 1, modifiers: 1 });
  await until(`!document.querySelector('#pickBox').hidden && __store.st.selection?.line===57`);
  await check(`(()=>{const b=document.querySelector('#pickBox').getBoundingClientRect(),r=document.querySelector('#shot').getBoundingClientRect(),n=__pointNode.bounds,k=${fitK};const i=document.querySelector('#shot');return r.width/r.height>Number(i.dataset.fullW)/Number(i.dataset.fullH)*1.2 && Math.abs(b.x-(r.x+n[0]*k))<2 && Math.abs(b.y-(r.y+n[1]*k))<2 && Math.abs(b.width-(n[2]-n[0])*k)<2 && Math.abs(b.height-(n[3]-n[1])*k)<2})()`, "레터박스한 그림에서 가리킨 박스 좌표 일치");
  if (process.env.LETTERBOX_SCREENSHOT) { const r = await send("Page.captureScreenshot", { format: "png" }); await writeFile(process.env.LETTERBOX_SCREENSHOT, Buffer.from(r.data, "base64")); }
  await evaluate(`document.querySelector('#lbTest').remove()`); await pause(100);
  const pointAt = async () => {
    const at = await evaluate(`(()=>{const n=__pointNode.bounds,r=document.querySelector('#shot').getBoundingClientRect(),k=r.width/Number(document.querySelector('#shot').dataset.fullW);return{x:r.x+(n[0]+n[2])/2*k,y:r.y+(n[1]+n[3])/2*k}})()`);
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, ...at, button: "left", clickCount: 1, modifiers: 1 });
    await until(`!!document.querySelector('.pc-float') && getComputedStyle(document.querySelector('.pc-float')).visibility!=='hidden'`);
  };
  const apart = `(()=>{const c=document.querySelector('.pc-float')?.getBoundingClientRect();return !!c&&c.width>0&&['#panel','#zoomCtl'].every(id=>{const z=document.querySelector(id).getBoundingClientRect();return c.right<=z.left||c.left>=z.right||c.bottom<=z.top||c.top>=z.bottom})})()`;
  for (const [width, height] of [[1440, 1000], [1000, 640]]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }); await pause(400);
    await pointAt(); await pause(400);
    await check(`${apart} && ${zoomAt} && ${width >= 1180 ? panelAt : dockAt}`, `가리킨 결과 카드가 ${width >= 1180 ? '패널' : '독'} · 확대 캡슐과 겹치지 않는다 ${width}×${height}`);
  }
  await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 1000, deviceScaleFactor: 1, mobile: false }); await pause(300);
  await click("#zoomInBtn"); await pause(300);
  await click("#zoomPct"); await click('#zoomMenu [data-z="fit"]');
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await post("/viewer/resize", { size: "320x640" }); await until(`__store.st.focus.size?.key==='320x640'`); await settledRuler();
  await check(`document.querySelector('#rig').hidden && document.querySelector('#ua').style.transform===''`, "움직임 줄이기에서 공간 모션 없음");
  await evaluate(`window.__widths=[];window.__recordWidths=true;(function rec(){if(!__recordWidths)return;__widths.push(Math.round(document.querySelector('#ua .stage').getBoundingClientRect().width));requestAnimationFrame(rec)})()`);
  const from = await trackAt("w", 320), to = await trackAt("w", 500);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", ...from, button: "left", buttons: 1, clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", ...to, button: "left", buttons: 1 }); await pause(150);
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", ...to, button: "left", buttons: 0, clickCount: 1 });
  await untilOperable(until, `Math.abs(__store.st.focus.size?.widthDp-500)<=2`); await pause(300);
  await evaluate(`window.__recordWidths=false`);
  await check(`new Set(__widths).size<=2 && document.querySelector('#ua').style.transform===''`, "움직임 줄이기에서 슬라이더 틀은 이동 · 확대 없이 바뀐다");
  await send("Emulation.setDeviceMetricsOverride", { width: 480, height: 1000, deviceScaleFactor: 1, mobile: false }); await pause(200);
  await choose("fold8"); await untilOperable(until, `__store.st.focus.size?.device==='fold8'`); await pause(300);
  await check(`document.querySelector('#pnPick [data-sel="fold8"]').getAttribute('aria-checked')==='true' && ${dockAt} && (r=>r.left>=0&&r.right<=innerWidth)(document.querySelector('#pnBody').getBoundingClientRect())`, "좁은 창(480)에서도 독은 머리 줄 한 줄 · 메뉴로 고른다");
  await send("Emulation.setDeviceMetricsOverride", { width: 820, height: 1000, deviceScaleFactor: 1, mobile: false }); await pause(300);
  await check(`${dockAt} && document.querySelector('#panel').getBoundingClientRect().width<=${DOCK_MAX} && getComputedStyle(document.querySelector('#dcRot [data-part="chevron"]')).display!=='none'`, `820 창에서 독은 머리 줄 한 줄 · 펼친 Fold8 독 폭이 기준 이하 · 돌리기 ▾ 유지(${await evaluate(`document.querySelector('#panel').getBoundingClientRect().width`)}px)`);
  await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 1000, deviceScaleFactor: 1, mobile: false });
  await evaluate(`window.__resizeFlight={now:0,max:0,sent:[]};(f=>{window.fetch=(u,o)=>{if(JSON.parse(o?.body||'{}').path!=='/viewer/resize')return f(u,o);const s=__resizeFlight;s.now++;s.max=Math.max(s.max,s.now);const b=JSON.parse(o.body).body;s.sent.push(b.size||b.device);return f(u,o).finally(()=>s.now--)}})(window.fetch.bind(window))`);
  await evaluate(`for(const x of ['s26','fold8','ultra','s26'])document.querySelector('#pnPick [data-sel="'+x+'"]').click()`);
  await untilOperable(until, `__store.st.focus.size?.key==='s26' && document.querySelector('#rlW').value==='360' && document.querySelector('#rlH').value==='780'`);
  await check(`document.querySelector('#rlW').value==='360' && document.querySelector('#rlH').value==='780'`, "연타의 마지막 크기 적용");
  await check(`__resizeFlight.max===1 && __resizeFlight.sent.at(-1)==='s26'`, `연타의 크기 요청은 하나씩 나가고 마지막이 s26(${await evaluate(`JSON.stringify(__resizeFlight)`)})`);
  await openMenu(); await key("Escape"); await pause(250);
  await check(`document.querySelector('#pnSum').getAttribute('aria-expanded')==='false' && __store.st.screen==='focus' && document.querySelector('#pnSum [data-part="name"]').textContent==='S26'`, "Esc 는 메뉴만 닫고 작업 공간에 남는다");
  await openMenu(); await click("#wsTitle"); await pause(250);
  await check(`document.querySelector('#pnSum').getAttribute('aria-expanded')==='false'`, "메뉴 밖을 누르면 닫힌다");
  // 칸 이름이 가장 긴 접는 기기(펼친 Pixel 9 Pro Fold — 자세 버튼 셋)의 독도 폭 상한 안이다 — 칸 이름을 "Pixel 9 Pro Fold"로 늘리면 548px 로 넘는다(1000 창 실측)
  await pick("pixelfold", "device==='pixelfold'");
  await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 1000, deviceScaleFactor: 1, mobile: false }); await pause(300);
  await check(`document.querySelector('#panel').getBoundingClientRect().width<=${DOCK_MAX}`, `펼친 Pixel 9 Pro Fold 의 독 폭이 ${DOCK_MAX}px 이하(${await evaluate(`document.querySelector('#panel').getBoundingClientRect().width`)}px)`);
  await pick("s11ultra", "device==='s11ultra'");
  await check(`document.querySelector('#rlW').value==='1056' && document.querySelector('#rlH').value==='1691'`, "Tab S11 Ultra 는 1056×1691dp 로 그려진다");
  await click("#rlH"); await untilOperable(until, `!__store.st.focus.size?.device && __store.st.focus.size?.widthDp===1056 && __store.st.focus.size?.heightDp===1600`); await pause(400);
  await check(`document.querySelector('#rlH').value==='1600' && document.querySelector('#pnPick [data-sel="size"] [data-part="size"]').textContent==='1056×1600'`, `기기에서 dp 로 넘어가면 1691dp 가 한계 1600 으로 잘린다(${await evaluate(`document.querySelector('#rlH').value+' '+document.querySelector('#pnPick [data-sel="size"] [data-part="size"]').textContent`)})`);
  await pick("s26", "device==='s26'");
  await evaluate(`document.querySelector('#rlW').focus()`); await send("Input.insertText", { text: "5" });
  await check(`document.querySelector('#rlW').value==='5'`, `기기에서 숫자를 치면 친 글자가 남는다(${await evaluate(`document.querySelector('#rlW').value`)})`);
  await key("Escape"); await pause(300);
  await pick("duo", "device==='duo'");
  await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 1000, deviceScaleFactor: 1, mobile: false }); await pause(300);
  await check(`document.querySelector('#panel').getBoundingClientRect().width<=${DOCK_MAX}`, `펼친 Duo 의 독 폭이 ${DOCK_MAX}px 이하(${await evaluate(`document.querySelector('#panel').getBoundingClientRect().width`)}px)`);
  for (const width of [1000, 760, 700, 480, 360]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height: 1000, deviceScaleFactor: 1, mobile: false }); await pause(300);
    await check(`${dockAt} && ${zoomAt}`, `펼친 Duo 의 독이 ${width} 창에서 한 줄로 창 안 · 확대는 오른쪽 아래`);
  }
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false }); await pause(300);
  await check(`${panelAt} && !document.querySelector('#pnSum').checkVisibility() && !document.querySelector('#pnBody').inert && getComputedStyle(document.querySelector('#pnBody')).visibility==='visible' && document.querySelector('#panel').contains(document.querySelector('#devCtl')) && !document.querySelector('#devCtl').hidden && (()=>{const p=document.querySelector('#pnFold').getBoundingClientRect(),b=document.querySelector('#back').getBoundingClientRect(),t=document.querySelector('#wsName').getBoundingClientRect(),k=document.querySelector('#pnPick').getBoundingClientRect();return t.width>0&&t.left>=p.left&&t.right<=p.right&&t.top>=b.bottom&&t.bottom<=k.top})()`, "넓은 창(1440)에서 목록은 왼쪽 패널(뒤로 단추와 프리뷰 이름이 맨 위 · 늘 펼침), 기기 모양은 무대 위 가운데 도구 묶음 · 배율은 오른쪽 아래 캡슐");
  await evaluate(`document.querySelector('#pnPick [data-sel="s26"]').scrollIntoView({ block: 'nearest' })`); await pause(100);
  await click('#pnPick [data-sel="s26"]');
  await untilOperable(until, `__store.st.focus.size?.device==='s26'`); await pause(300);
  await check(`document.querySelector('#pnPick [data-sel="s26"]').getAttribute('aria-checked')==='true' && getComputedStyle(document.querySelector('#pnPick [data-sel="s26"]'),'::before').display==='none' && getComputedStyle(document.querySelector('#pnPick [data-sel="s26"]')).backgroundColor!=='rgba(0, 0, 0, 0)' && getComputedStyle(document.querySelector('#pnBody')).visibility==='visible' && ${panelAt} && getComputedStyle(document.body).getPropertyValue('--scene-below').trim()==='24px' && (()=>{const t=document.querySelector('#panel').getBoundingClientRect(),c=document.querySelector('#status').getBoundingClientRect(),w=document.querySelector('#rlW').getBoundingClientRect();return Math.abs(t.height-38)<=1 && Math.abs((t.top+t.bottom)/2-(c.top+c.bottom)/2)<=1 && w.top-t.bottom>=4})()`, `넓은 창에서는 메뉴를 열지 않고 고르고, 고른 줄은 라디오 점 없이 바탕으로, 목록은 열린 채 · 독은 헤더 띠에서 상태 캡슐과 같은 높이 · 아래 자리는 핸들 몫(아래 자리 ${await evaluate(`getComputedStyle(document.body).getPropertyValue('--scene-below')`)})`);
  const wideTop = await evaluate(`document.querySelector('#panel').getBoundingClientRect().top`);
  await send("Emulation.setDeviceMetricsOverride", { width: 1179, height: 1000, deviceScaleFactor: 1, mobile: false }); await pause(300);
  await check(`${dockAt} && ${zoomAt} && document.querySelector('#pnSum').checkVisibility() && Math.abs(document.querySelector('#panel').getBoundingClientRect().top-${wideTop})<=1`, "전환 폭(1180) 바로 아래 창도 독은 머리 줄 같은 높이 · 확대는 오른쪽 아래");
  await check(`__errors.length===0`, "브라우저 오류 0");
  const screenshot = process.env.RESIZE_SCREENSHOT;
  if (screenshot) { const r = await send("Page.captureScreenshot", { format: "png" }); await writeFile(screenshot, Buffer.from(r.data, "base64")); }
  await post("/viewer/exit", {});
  await until(`__store.st.screen==='board' && document.querySelector('#resizeScene').hidden`);
  await check(`!document.body.classList.contains('resizing-ui') && document.querySelector('#stage')===__stage && __stage.parentElement===__parent && !__stage.closest('.resize-wrap')`, "보드 복귀 때 피커와 크기 해제");
  console.log(`총 ${checked}개 통과`);
} finally {
  await browser?.close();
}
