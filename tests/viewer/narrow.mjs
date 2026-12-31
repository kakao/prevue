import assert from "node:assert/strict";
import { viewerFile, openFile, requireServer, toBoard } from "./prevue-server.mjs";
import { openChrome, pause } from "./browser.mjs";

const viewer = process.argv[2];
assert(viewer, "node tests/viewer/narrow.mjs <전용 프리뷰 서버 URL>");
await requireServer(viewer);
await openFile(viewer, "PearlPreviews.kt");
await toBoard(viewer);
let browser, checked = 0;
try {
  browser = await openChrome({ timeout: 15_000, wait: 15_000, poll: 80, diagnostics: null });
  const { send, evaluate, until } = browser;
  const check = (ok, name, detail) => { assert(ok, `${name} — ${JSON.stringify(detail)}`); checked++; console.log(`통과 ${checked}: ${name}`, detail ?? ""); };
  const click = async selector => {
    const at = await evaluate(`(() => {const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, button: "left", clickCount: 1 });
  };
  const key = async (k, code) => { for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: 27 }); };
  const size = async width => {
    await send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
    await until(`innerWidth === ${width}`);
    await pause(400);
  };
  const drawer = `document.body.classList.contains('rail-drawer')`;
  const railShown = `(() => { const r = document.getElementById('rail').getBoundingClientRect(); return getComputedStyle(document.getElementById('rail')).visibility === 'visible' && r.right > 0 && r.left >= 0; })()`;
  const drinkCards = '#cards [data-part=card][data-fn="DrinkByKindPreview"]';
  const drinkNames = ['FRUIT_TEA', 'MILK_TEA', 'MATCHA', 'COFFEE', 'SMOOTHIE', 'YOGURT'];
  const move = (x, y) => send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  const checkDrinkName = async (card, name, lang, state) => {
    const measured = await evaluate(`(() => {
      const card = ${card}, label = card.querySelector('[data-part=caption] [data-part=name]'), button = card.querySelector('[data-part=open]');
      const range = document.createRange();
      range.selectNodeContents(label);
      const text = range.getBoundingClientRect(), slot = label.getBoundingClientRect();
      return {
        name: label.textContent, cardWidth: card.getBoundingClientRect().width,
        textWidth: text.width, slotWidth: slot.width, overflow: text.right - slot.right,
        buttonWidth: button.getBoundingClientRect().width, visible: label.checkVisibility(),
      };
    })()`);
    check(measured.name === name && measured.visible && measured.textWidth > 0 && measured.buttonWidth > 0
      && Math.abs(measured.cardWidth - 166.7) < 0.1 && measured.overflow <= 0.02,
    `${lang} · ${name} · ${state}에서 이름 전체가 보인다`, measured);
  };

  await send("Page.enable");
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await size(360);
  await send("Page.navigate", { url: viewerFile(viewer) });
  await until(`document.querySelectorAll('#cards > [data-part=group]').length > 0 && [...document.querySelectorAll('#cards [data-part=card]')].some(c => c.querySelector('[data-part=stage] img')?.style.width)`, 30_000);

  for (const width of [360, 480, 640]) {
    await size(width);
    const m = await evaluate(`(() => {
      const main = document.querySelector('main'), cards = document.getElementById('cards'), rows = document.getElementById('staleRows');
      const groups = [...cards.querySelectorAll(':scope > [data-part=group]')].map(g => [...g.querySelectorAll('[data-part=card]')].map(c => Math.round(c.getBoundingClientRect().top)));
      const multi = groups.filter(t => t.length > 1);
      return { iw: innerWidth, rail: getComputedStyle(document.body).getPropertyValue('--rail-w').trim(), mainLeft: main.getBoundingClientRect().left,
        multi: multi.length, oneColumn: multi.filter(t => t[0] !== t[1]).length,
        cardLeft: Math.round(cards.querySelector('[data-part=card]').getBoundingClientRect().left),
        staleText: Math.round(rows.getBoundingClientRect().left + parseFloat(getComputedStyle(rows).paddingLeft)),
        pad: getComputedStyle(main).paddingLeft };
    })()`);
    check(m.iw === width && m.multi > 0, `${width}px 창 · 장이 여럿인 묶음이 있다`, m);
    check(m.mainLeft === 0, `${width}px 창 · 레일이 본문을 밀지 않는다`, { rail: m.rail, mainLeft: m.mainLeft });
    check(m.oneColumn === 0, `${width}px 창 · 묶음의 앞 두 장이 같은 줄에 놓인다`, { multi: m.multi, oneColumn: m.oneColumn });
    check(m.staleText === m.cardLeft && m.pad === "12px", `${width}px 창 · 낡음 띠 글자와 카드의 왼쪽 선이 같다(12px)`, { staleText: m.staleText, cardLeft: m.cardLeft, pad: m.pad });
  }

  await size(480);
  check(!(await evaluate(railShown)), "서랍은 처음에 닫혀 있다");
  check(await evaluate(`getComputedStyle(document.getElementById('railToggle')).display !== 'none'`), "좁은 창 헤더에 레일 단추가 보인다");
  await click("#railToggle");
  await until(`${drawer} && ${railShown}`);
  check(await evaluate(`document.getElementById('railToggle').getAttribute('aria-expanded') === 'true' && document.getElementById('rail').getBoundingClientRect().width === 200`), "단추로 열면 200px 레일이 보드 위에 뜬다");
  await key("Escape", "Escape");
  await until(`!${drawer}`);
  check(await evaluate(`document.getElementById('railToggle').getAttribute('aria-expanded') === 'false'`), "Esc 로 닫힌다");
  await click("#railToggle");
  await until(drawer);
  await click("#railScrim");
  await until(`!${drawer}`);
  check(true, "덮개를 누르면 닫힌다");
  await click("#railToggle");
  await until(`${drawer} && ${railShown}`);
  check(await evaluate(`[...document.querySelectorAll('#railList [role=tab]:not([data-leaving]) [data-part=name]')].every(n => n.textContent.length > 0 && n.scrollWidth <= n.clientWidth)`), "서랍의 줄 이름이 줄임 규칙대로 들어간다");
  await click("#railList [aria-selected=true]:not([data-leaving])");
  await until(`!${drawer}`);
  check(true, "파일 줄을 누르면 닫힌다");
  if (await evaluate(`document.querySelectorAll('#railList [role=tab]:not([data-leaving])').length > 1`)) {
    const before = await evaluate(`document.querySelector('#railList [aria-selected=true]:not([data-leaving])').dataset.key`);
    const shiftArrow = async k => { for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: k, code: k, modifiers: 8, windowsVirtualKeyCode: k === "ArrowLeft" ? 37 : 39 }); };
    await click("#railToggle");
    await until(drawer);
    const last = await evaluate(`[...document.querySelectorAll('#railList [role=tab]:not([data-leaving])')].at(-1).ariaSelected === 'true'`);
    const [away, back] = last ? ["ArrowLeft", "ArrowRight"] : ["ArrowRight", "ArrowLeft"];
    await shiftArrow(away);
    await until(`document.querySelector('#railList [aria-selected=true]:not([data-leaving])')?.dataset.key !== ${JSON.stringify(before)}`);
    await until(`!${drawer}`);
    check(true, "단축키로 탭을 옮기면 닫힌다");
    await shiftArrow(back);
    await until(`document.querySelector('#railList [aria-selected=true]:not([data-leaving])')?.dataset.key === ${JSON.stringify(before)}`);
    await pause(800);
  }
  await click("#railToggle");
  await until(drawer);
  await size(900);
  await until(`!${drawer}`);
  const wide = await evaluate(`({ rail: getComputedStyle(document.body).getPropertyValue('--rail-w').trim(), main: document.querySelector('main').getBoundingClientRect().left,
    toggle: getComputedStyle(document.getElementById('railToggle')).display, pad: getComputedStyle(document.querySelector('main')).paddingLeft })`);
  check(wide.rail === "208px" && wide.main === 208 && wide.toggle === "none" && wide.pad === "24px", "넓히면 서랍이 풀리고 원래 레일 · 여백으로 돌아간다", wide);

  await size(1440);
  for (const lang of ['en', 'ko']) {
    const url = new URL(viewer);
    url.searchParams.set('lang', lang);
    await move(1, 1);
    await send("Page.navigate", { url: viewerFile(url.href) });
    await until(`document.documentElement.lang === '${lang}'
      && document.querySelector(${JSON.stringify(drinkCards)})?.style.width`, 30_000);
    await evaluate('document.fonts.ready.then(() => true)');
    const cards = `document.querySelectorAll(${JSON.stringify(drinkCards)})`;
    assert.equal(await evaluate(`${cards}.length`), drinkNames.length, `${lang} · DrinkByKindPreview 카드 수`);
    for (const [index, name] of drinkNames.entries()) {
      const card = `${cards}[${index}]`;
      const button = `${card}.querySelector('[data-part=open]')`;
      await checkDrinkName(card, name, lang, '기본 상태');
      const { x, y } = await evaluate(`(() => {
        ${card}.scrollIntoView({ block: 'center' });
        const r = ${button}.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })()`);
      await move(x, y);
      await until(`${card}.matches(':hover')`);
      await checkDrinkName(card, name, lang, '호버');
      await move(1, 1);
      await until(`!${card}.matches(':hover')`);
      for (const type of ['keyDown', 'keyUp']) {
        await send("Input.dispatchKeyEvent", { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      }
      await evaluate(`${button}.focus()`);
      await until(`${button}.matches(':focus-visible')`);
      await checkDrinkName(card, name, lang, '키보드 포커스');
      await evaluate(`${button}.blur()`);
    }
  }
  console.log(`좁은 창 검사 ${checked}개 통과`);
} finally {
  await browser?.close();
}
