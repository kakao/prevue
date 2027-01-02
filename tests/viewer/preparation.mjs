import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serverFetch, viewerFile, requireServer, toBoard } from './prevue-server.mjs';
import { openChrome, pause } from './browser.mjs';

const viewer = process.argv[2];
let bootstrap = process.argv[3];
assert(viewer, 'node tests/viewer/preparation.mjs <전용 픽스처 뷰어 URL> [준비 화면 URL]');
await requireServer(viewer);
let browser, checked = 0;
try {
  browser = await openChrome({
    timeout: 15_000, wait: 12_000, poll: 40,
    diagnostics: '({url:location.href,errors:window.__errors,scene:document.querySelector("#preparation")?.outerHTML.slice(0,500)})',
  });
  const { send, evaluate, until, on } = browser;
  const check = async (expression, label) => { assert(await evaluate(expression), label); console.log(`통과 ${++checked}: ${label}`); };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__errors=[];window.__events=[];
    document.addEventListener('readystatechange', () => {
      if (document.readyState !== 'interactive') return;
      const initial = document.querySelector('#preparation');
      if (!initial) return;
      window.__handoff = { initial, gap: false, duplicate: false };
      const check = () => {
        const count = document.querySelectorAll('#preparation').length;
        if (count > 1) __handoff.duplicate = true;
        if (!count && !document.querySelector('#boardView:not([hidden]) [data-part=card]')) __handoff.gap = true;
      };
      new MutationObserver(check).observe(document.body, { childList: true });
    });
    addEventListener('error',e=>__errors.push(e.message));addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));
    const RealSource=EventSource;window.EventSource=class extends RealSource{constructor(...a){super(...a);__events.push(this);this.addEventListener('message',e=>{try{const b=JSON.parse(e.data).state?.boot;if(b)window.__boot=b}catch{}})}};
    window.__inject=s=>{if(!window.__boot)throw Error('실제 SSE 상태가 아직 오지 않아 boot 를 모른다');__events.at(-1).dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type:'state',state:{...s,boot:__boot}})}))};
  ` });
  let state = await toBoard(viewer);
  if (!state.board) {
    await send('Page.navigate', { url: bootstrap || viewerFile(viewer) });
    await until(`!document.querySelector('#preparation') && document.querySelector('#galleryView')?.hidden===false && !!document.querySelector('#galleryView [data-gallery=card]')`);
    await check(`!document.querySelector('#viewer>main').inert`, '파일 미지정 준비는 실제 갤러리로 연결');
    await until(`[...document.querySelectorAll('#galleryView [data-gallery=file]')].some(el=>el.dataset.tip==='PearlPreviews'||el.textContent==='PearlPreviews')`);
    await evaluate(`[...document.querySelectorAll('#galleryView [data-gallery=file]')].find(el=>el.dataset.tip==='PearlPreviews'||el.textContent==='PearlPreviews').closest('[data-gallery=open]').click()`);
    await until(`!!document.querySelector('[data-sheet=panel][data-ready] [data-sheet=go]')`);
    await evaluate(`document.querySelector('[data-sheet=go]').click()`);
    await until(`import('/js/store.js').then(m=>m.store.st?.screen==='board' && !m.store.st.busy)`);
    await check(`!document.querySelector('#boardView').hidden && document.querySelector('#galleryView').hidden && document.querySelector('[data-part=card] img').naturalWidth>0`, '갤러리에서 고른 파일이 보드로 열림');
    state = await serverFetch(new URL('/viewer/state', viewer)).then(response => response.json());
    bootstrap = null;
  }
  const file = state.board.file;
  const navigate = async (age = 5000) => {
    const url = new URL(viewer);
    Object.entries({ prepare: '1', id: 'browser-check', started: Date.now() - age, file }).forEach(([key, value]) => url.searchParams.set(key, value));
    await send('Page.navigate', { url: viewerFile(url.href) });
  };
  const drawn = () => until(`document.querySelector('#preparation')?.dataset.screen==='drawn' && document.querySelector('#preparation .preview').naturalWidth>0`);
  const done = () => until(`!document.querySelector('#preparation')`);
  const ripple = () => evaluate(`new Promise(done=>{const end=performance.now()+9000;(function look(){const k=[...document.querySelectorAll('[data-part=card],[data-part=heading]')].flatMap(el=>el.getAnimations()).map(a=>[a.effect.getKeyframes()[0].transform??null,a.effect.getTiming().duration]);if(k.length||performance.now()>end)done(k);else setTimeout(look,5)})()})`);
  const settled = `[...document.querySelectorAll('[data-part=card],[data-part=heading]')].filter(el=>{const r=el.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth}).every(el=>getComputedStyle(el).opacity==='1'&&getComputedStyle(el).filter==='none'&&!el.getAnimations().length)`;
  const flying = () => until(`!!document.querySelector('#preparation .prep-frame')?.getAnimations().some(a=>a.effect.getKeyframes().some(k=>k.transform))`);
  const key = async value => {
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: value, code: value === ' ' ? 'Space' : value });
  };
  if (bootstrap) {
    await send('Page.navigate', { url: bootstrap }); await drawn();
    await check(`location.origin===${JSON.stringify(new URL(viewer).origin)}`, '준비 서버가 같은 요청의 실제 뷰어로 연결');
    await key('Enter'); await done();
  }

  let hold = true, held = [];
  on('Fetch.requestPaused', ({ requestId, request }) => {
    if (hold && request.postData?.includes('.png?')) held.push(requestId);
    else send('Fetch.continueRequest', { requestId }).catch(() => {});
  });
  await send('Fetch.enable', { patterns: [{ urlPattern: '*/viewer/request', requestStage: 'Response' }] });
  await navigate();
  await until(`document.querySelector('#preparation')?.dataset.phase==='render'`);
  await pause(250);
  await check(`document.querySelector('#preparation').dataset.screen==='loading'`, '이미지 디코드 전에는 첫 렌더 단계 유지');
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 1, mobile: false });
  const narrow = `(()=>{
    const host = document.querySelector('#preparation').getBoundingClientRect();
    const rect = selector => document.querySelector('#preparation ' + selector).getBoundingClientRect();
    const frame = rect('.prep-frame'), copy = rect('.loading-copy'), pill = rect('.prep-pill'), mark = rect('.prep-mark');
    return [frame, copy, pill, mark].every(r => r.width > 0 && r.height > 0 && r.left >= host.left && r.right <= host.right && r.top >= host.top && r.bottom <= host.bottom)
      && Math.abs(frame.left + frame.width / 2 - (host.left + host.width / 2)) < 1 && frame.bottom <= copy.top && copy.bottom < mark.top;
  })()`;
  await until(narrow);
  await check(narrow, '360px 창에서 그림이 가운데 놓이고 문구와 진행 표시, 워드마크가 잘리거나 겹치지 않음');
  await check(`__handoff.initial !== document.querySelector('#preparation') && !__handoff.initial.isConnected
    && document.querySelector('#viewer > main').inert && ['header','#rail','main','#staleBar'].every(part => getComputedStyle(document.querySelector('#viewer > ' + part)).opacity === '0')`,
    '초기 장면을 런타임 장면으로 바꾸고 준비 중인 보드의 표시와 입력을 차단');
  await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 680, deviceScaleFactor: 1, mobile: false });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await until(`document.querySelector('#preparation')?.dataset.theme==='dark'`);
  await check(`(()=>{const h=document.querySelector('#preparation'),m=h.querySelector('.prep-mark').getBoundingClientRect();return !('palette' in h.dataset) && !h.querySelector('.prep-bar') && h.getBoundingClientRect().top===0 && h.querySelector('.prep-mark').textContent.trim()==='Prevue' && m.left<innerWidth/2 && m.top>innerHeight/2})()`, '머리 막대 없이 왼쪽 아래 워드마크');
  await evaluate(`window.headlineAt=()=>{const e=document.querySelector('#headline');e.getAnimations().forEach(a=>a.finish());return e.getBoundingClientRect().top};window.headlineTop=headlineAt()`);
  hold = false;
  await Promise.all(held.splice(0).map(requestId => send('Fetch.continueRequest', { requestId })));
  await drawn();
  await check(`['header','#rail','main','#staleBar'].every(part => getComputedStyle(document.querySelector('#viewer > ' + part)).opacity === '1')`, '준비 화면을 걷을 때 머리와 레일, 본문과 낡음 띠를 함께 드러낸다');
  const bloom = await evaluate(`(()=>{const h=document.querySelector('#preparation'),i=h.querySelector('.preview'),picked=document.querySelector('[data-part=card][data-i="'+i.dataset.index+'"] [data-part=stage] img');const cards=[...document.querySelectorAll('[data-part=card] [data-part=stage]')].map(stage=>({stage,r:stage.getBoundingClientRect()}));const x=(Math.min(...cards.map(c=>c.r.left))+Math.max(...cards.map(c=>c.r.right)))/2,y=(Math.min(...cards.map(c=>c.r.top))+Math.max(...cards.map(c=>c.r.bottom)))/2;cards.sort((a,b)=>Math.hypot(a.r.x+a.r.width/2-x,a.r.y+a.r.height/2-y)-Math.hypot(b.r.x+b.r.width/2-x,b.r.y+b.r.height/2-y));const masked=getComputedStyle(i).maskImage.includes('radial-gradient'),blooming=i.getAnimations().some(a=>a.effect.getKeyframes()[0].filter==='blur(14px)');h.querySelectorAll('.prep-frame,.preview,.prep-bones,.prep-panel').forEach(e=>e.getAnimations().forEach(a=>a.finish()));const p=i.getBoundingClientRect(),s=h.querySelector('.prep-slot').getBoundingClientRect();return {open:!document.body.classList.contains('preparing')&&!document.querySelector('#viewer>main').inert,same:i.src===picked.src,center:cards[0].stage.closest('[data-part=card]').dataset.i===i.dataset.index,still:Math.abs(headlineAt()-headlineTop)<1,bloom:masked&&blooming&&h.dataset.reveal==='bloom',sharp:getComputedStyle(i).opacity==='1'&&getComputedStyle(h.querySelector('.prep-bones')).opacity==='0',floor:Math.abs(p.bottom-s.bottom)<1&&p.height<=s.height+1,dots:[...h.querySelectorAll('.prep-dots i')].every(d=>d.dataset.on==='true')}})()`);
  for (const [key, label] of Object.entries({ open: '렌더가 준비되면 보드 조작은 연출 대기 없이 활성화', same: '완료 이미지와 도착 카드가 같은 실제 PNG', center: '화면 아래까지 포함한 보드 전체의 중앙 카드 선택', still: '그림이 맺혀도 제목 자리가 그대로', bloom: '일반 준비는 가운데서 번지며 흐림이 걷히는 블룸으로 맺힘', sharp: '맺힌 뒤에는 골격 대신 선명한 실제 PNG', floor: '실제 그림은 그림 자리 바닥에 붙어 위로 선다', dots: '완료하면 점 넷이 다 참' })) {
    assert(bloom[key], `${label} ${JSON.stringify(bloom)}`);
    console.log(`통과 ${++checked}: ${label}`);
  }
  await send('Page.captureScreenshot', { format: 'png' }).then(result => writeFile(join(tmpdir(), 'prevue-preparation-drawn.png'), Buffer.from(result.data, 'base64')));
  const [enterMs, fadeMs] = await evaluate(`['--duration-medium2','--duration-medium1'].map(n=>parseFloat(getComputedStyle(document.documentElement).getPropertyValue(n)))`);
  const wave = await ripple();
  assert(wave.length > 0 && wave.every(([t, d]) => t === null || /^translateY\(8px\) scale\(0?\.97\)$/.test(t) && d === enterMs) && wave.some(([t]) => t === null), JSON.stringify(wave));
  console.log(`통과 ${++checked}: 일반 준비는 자기 카드로 날아가 앉고 나머지 카드 · 그룹 이름이 물결로 들어옴`);
  await done();
  await check(`!__handoff.gap && !__handoff.duplicate && document.querySelectorAll('#viewer > main').length === 1`,
    '첫 장면부터 보드까지 빈 화면이나 중복 준비 장면 없이 인계');
  await check(settled, '착지 뒤 장면이 걷히고 화면 안 카드 · 그룹 이름이 모두 불투명 · 남은 애니메이션 없음');

  for (const [age, tempo] of [[0, 'fast'], [5000, 'normal']]) {
    await navigate(age); await drawn();
    await check(`document.querySelector('#preparation').dataset.tempo===${JSON.stringify(tempo)}`, `${tempo} 준비 리듬 선택`);
    await key(tempo === 'fast' ? ' ' : 'Enter'); await done();
    await check(`!document.querySelector('#viewer>main').inert && ${settled}`, `${tempo} 준비에서 맺힘 중 키보드 즉시 진입`);
  }

  await navigate(); await drawn(); await flying();
  await evaluate(`document.body.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))`); await done();
  await check(settled, '비행 중 클릭은 남은 연출 없이 바로 보드');
  await navigate(); await drawn(); await flying();
  await key('Enter'); await done();
  await check(settled, '비행 중 Enter는 남은 연출 없이 바로 보드');
  await evaluate(`import('/js/preparation-scene.js').then(m=>{window.scene=m.createScene({file:'Geometry.kt',started:Date.now(),phase:'project'})})`);
  await evaluate(`window.tops=[];window.top_=()=>{const e=scene.host.querySelector('#headline');[e,scene.host.querySelector('.prep-stage')].forEach(n=>n.getAnimations().forEach(a=>a.finish()));return tops.push(e.getBoundingClientRect().top)};top_();scene.setPhase('environment');top_()`);
  await check(`(()=>{const h=scene.host;return !('form' in h.dataset) && [...h.querySelectorAll('.prep-bones i')].filter(i=>i.dataset.off==='false').length===4})()`, '환경 단계는 형태를 모르는 중립 골격');
  for (const [width, height, form, flat] of [[360, 780, 'phone', false], [1280, 800, 'tablet', false], [891, 411, 'landscape', false], [200, 230, 'component', false], [150, 48, 'component', true], [400, 56, 'component', true]]) {
    await evaluate(`scene.setPhase('render');scene.fit({width:${width},height:${height},unit:'dp'});top_()`);
    await check(`(()=>{const h=scene.host,w=parseFloat(h.style.getPropertyValue('--frame-w')),ht=parseFloat(h.style.getPropertyValue('--frame-h')),slot=h.querySelector('.prep-slot').getBoundingClientRect().height;return h.dataset.form===${JSON.stringify(form)} && h.dataset.flat===${JSON.stringify(String(flat))} && w<=520 && ht<=slot+1 && Math.abs(w/ht-${width / height})<.02})()`, `${width}×${height} 는 ${form}${flat ? '(납작)' : ''} 골격 · 비율 · 크기 상한`);
  }
  await check(`tops[0]<tops[1]-40 && tops.slice(1).every(t=>Math.abs(t-tops[1])<1)`, '칩일 때만 묶음이 가운데로 올라가고, 한 장으로 자란 뒤로는 단계 · 형태가 바뀌어도 제목 자리가 그대로');
  await check(`getComputedStyle(scene.host.querySelector('.prep-shine')).animationName==='prep-shimmer' && scene.host.querySelectorAll('[data-spinner]').length===1 && scene.host.querySelector('[data-spinner]').getAnimations().length===1`, '그리기 단계는 쉬머가 지나가고 스피너는 캡슐의 하나');
  await evaluate(`scene.setPhase('environment');window.title=scene.host.querySelector('#headline');window.detail=scene.host.querySelector('#detail');detail.getAnimations().forEach(a=>a.finish());scene.setPhase('render')`);
  await check(`title.getAnimations().length>0 && detail.getAnimations().length===0`, '단계 변경은 바뀐 제목만 전환');
  await check(`(()=>{const f=()=>[...scene.host.querySelectorAll('.prep-dots i')].map(i=>i.dataset.on);const r=f();scene.setPhase('drawn');const d=f();scene.setPhase('render');return r.join()==='true,true,true,false'&&d.every(v=>v==='true')&&/^\\d+(초|s)$/.test(scene.host.querySelector('#clock').textContent)})()`, '캡슐 점 넷 — 지난 단계와 지금 단계까지 켜짐');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: 'light' }] });
  await until(`scene.host.dataset.reduced==='true'`);
  await check(`!scene.host.querySelector('[data-spinner]').getAnimations().length`, '모션 줄이기에서 스피너 회전 정지');
  await check(`(()=>{const h=scene.host,bone=[...h.querySelectorAll('.prep-bones i')].find(i=>i.dataset.off==='false');return h.dataset.reduced==='true' && getComputedStyle(h.querySelector('.prep-shine')).animationName==='none' && getComputedStyle(bone).animationName==='prep-pulse' && getComputedStyle(h.querySelector('.prep-frame')).transitionProperty==='border-radius' && !h.querySelector('#headline').getAnimations().length})()`, '모션 줄이기는 쉬머 대신 제자리 맥박 · 자람과 제목 이동 생략');
  await evaluate(`scene.fail('프로젝트 빌드 실패')`);
  await check(`scene.host.dataset.screen==='failure' && scene.host.querySelector('#detail').textContent.includes('빌드 실패') && !scene.host.querySelector('.failure-help').hidden && !scene.host.querySelector('button') && scene.host.querySelector('.prep-pill').hidden && top_() && Math.abs(tops.at(-1)-tops[1])<1`, '실패 원인과 요청 문구만 표시하고 재시도 버튼 없음 · 캡슐이 걷히고 제목 자리는 그대로');
  await evaluate(`scene.destroy()`);
  await navigate(); await drawn();
  await check(`document.querySelector('#preparation').dataset.reduced==='true'`, '실제 렌더 전환도 모션 줄이기 적용');
  await check(`document.querySelector('#preparation').dataset.reveal==='fade'`, '모션 줄이기의 맺힘은 블룸 대신 페이드');
  const fade = await ripple();
  assert(fade.length > 0 && fade.every(([t, d]) => t === 'none' && d === fadeMs), JSON.stringify(fade));
  console.log(`통과 ${++checked}: 모션 줄이기에서는 이동 없이 페이드만`);
  await done();
  await check(settled, '모션 줄이기 착지 뒤 카드가 모두 불투명');

  await evaluate(`(async()=>{window.real=await fetch('/viewer/state').then(r=>r.json());window.beforeImage=document.querySelector('[data-part=card] [data-part=stage] img').src;__inject({...real,version:real.version+1000,busy:true,buildPending:true,stale:[]})})()`);
  await check(`!document.querySelector('#buildNotice').hidden && document.querySelector('[data-part=card] [data-part=stage] img').src===beforeImage && getComputedStyle(document.querySelector('[data-part=card] [data-part=stage] img')).opacity==='1' && getComputedStyle(document.querySelector('[data-part=card] [data-part=stage] img')).filter==='none'`, '외부 빌드 대기는 정상 PNG를 선명하게 유지하고 작은 안내 표시');
  await evaluate(`__inject({...real,version:real.version+1001})`);
  await check(`document.querySelector('#buildNotice').hidden`, '복구 상태를 받으면 대기 안내 해제');
  await send('Emulation.setEmulatedMedia', { features: [] });
  hold = true;
  await navigate();
  await until(`!!window.__boot && document.querySelector('#preparation')?.dataset.phase==='render'`);
  await evaluate(`(async()=>{const current=await fetch('/viewer/state').then(r=>r.json());__inject({...current,version:current.version+1000,
    board:{...current.board,groups:[]},busy:false,stale:[{head:'Gradle',why:['Platform.kt']}]})})()`);
  await done();
  await check(`!document.querySelector('#viewer>main').inert && document.querySelector('#staleBar[data-open]')?.textContent.includes('Platform.kt')
    && getComputedStyle(document.querySelector('#status')).display==='none'
    && !document.querySelector('[data-part=card]')`, '클래스가 없는 보드는 첫 그림을 기다리지 않고 실패 표시 없이 빌드 안내만 표시');
  hold = false;
  await Promise.all(held.splice(0).map(requestId => send('Fetch.continueRequest', { requestId })));
  hold = true;
  await navigate();
  await until(`document.querySelector('#preparation')?.dataset.phase==='render'`);
  await evaluate(`(async()=>{window.actual=await fetch('/viewer/state').then(r=>r.json());__events.at(-1).dispatchEvent(new Event('error'))})()`);
  await until(`document.querySelector('#preparation')?.dataset.screen==='failure'`);
  hold = false;
  await Promise.all(held.splice(0).map(requestId => send('Fetch.continueRequest', { requestId })));
  await evaluate(`__inject({...actual,version:actual.version+1000})`);
  await pause(200);
  await check(`document.querySelector('#preparation')?.dataset.screen==='failure'`, '중단 뒤 도착한 PNG·옛 성공 상태가 실패 화면을 덮지 않음');
  await evaluate(`__inject({...actual,version:actual.version+1001,board:{...actual.board,gen:actual.board.gen+1}})`);
  await done();
  await check(`!document.querySelector('#viewer>main').inert`, '실패 뒤 새 렌더 세대의 재요청은 정상 보드로 연결');
  hold = true;
  await navigate();
  await until(`!!window.__boot && document.querySelector('#preparation')?.dataset.phase==='render'`);
  await evaluate(`(async()=>{window.actual=await fetch('/viewer/state').then(r=>r.json());__inject({...actual,version:actual.version+1000,screen:'empty',board:null});__events.at(-1).dispatchEvent(new Event('error'))})()`);
  await until(`document.querySelector('#preparation')?.dataset.screen==='failure'`);
  await check(`/다시 띄워|open it again/.test(document.querySelector('#preparation #detail').textContent)`, '준비 중 연결이 끊기면 다시 열어 달라고 요청하도록 안내');
  hold = false;
  await Promise.all(held.splice(0).map(requestId => send('Fetch.continueRequest', { requestId })));
  await evaluate(`__inject({...actual,version:actual.version+1001,board:{...actual.board,gen:0}})`);
  await until(`!document.querySelector('#preparation')`);
  await check(`!document.querySelector('#viewer>main').inert`, '보드 없이 실패한 뒤 처음 열린 보드는 실패 화면을 걷음');
  hold = true;
  await navigate();
  await until(`document.querySelector('#preparation')?.dataset.phase==='render'`);
  await evaluate(`(async()=>{window.actual=await fetch('/viewer/state').then(r=>r.json());__inject({...actual,version:actual.version+1000,board:{...actual.board,file:actual.board.file+'.other'}})})()`);
  await done();
  hold = false;
  await Promise.all(held.splice(0).map(requestId => send('Fetch.continueRequest', { requestId })));
  await pause(200);
  await check(`!document.querySelector('#preparation')`, '파일 변경 뒤 옛 디코드 결과가 준비 화면을 되살리지 않음');
  await evaluate(`window.name=JSON.stringify({id:'browser-check',headline:'HANDED',detail:'DETAIL',now:'NOW'})`);
  await navigate();
  await until(`document.querySelector('#preparation')?.dataset.screen==='loading'`);
  await check(`document.querySelectorAll('#preparation').length===1 && document.documentElement.classList.contains('preparation-cover') && window.name==='' && parseFloat(document.querySelector('#preparation').style.getPropertyValue('--spin-offset'))<=0`, '초기 부트가 준비 장면을 이어받고 window.name 을 비움');
  await drawn(); await key('Enter'); await done();
  await check(`__errors.length===0`, '브라우저 오류 없음');
  console.log(`완료: ${checked}개 검사. 스크린숏 ${join(tmpdir(), 'prevue-preparation-drawn.png')}`);
} finally {
  await browser?.close();
}
