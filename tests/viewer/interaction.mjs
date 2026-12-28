export function attachStore(evaluate) {
  return evaluate("import('/js/store.js').then(({ store }) => { window.__store = store; })");
}

export const operable = `(q => !!q('#shot')?.dataset.url?.startsWith('/stream')
  && !q('#stage').classList.contains('resize-hidden')
  && q('#resizeScene').classList.contains('at-rest')
  && !q('#focusView').classList.contains('morph-hold'))(s => document.querySelector(s))`;

export function untilOperable(until, also, ms) {
  return until(also ? `(${operable}) && (${also})` : operable, ms);
}

export function untilStageStill(evaluate) {
  return evaluate(`new Promise(done => { let last = '', same = 0; (function frame() { const r = document.querySelector('#stage').getBoundingClientRect(), now = [r.x, r.y, r.width, r.height].join(); same = now === last ? same + 1 : 0; last = now; if (same >= 3) done(true); else requestAnimationFrame(frame); })(); })`);
}

export const recordTouchPosts = `
  window.__touches = [];
  window.__wheels = [];
  {
    const fetch = window.fetch;
    window.fetch = (url, options) => {
      if (options?.method === 'POST') {
        const envelope = JSON.parse(options.body || "{}");
        const pathname = envelope.path || new URL(url, location.href).pathname;
        if (pathname === '/viewer/touch') window.__touches.push(envelope.body || envelope);
        if (pathname === '/viewer/wheel') window.__wheels.push(envelope.body || envelope);
      }
      return fetch(url, options);
    };
  }
`;

export function mouseInput(send) {
  const move = (at, modifiers = 0, buttons = 0) =>
    send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at, modifiers, buttons });
  const button = (type, at, modifiers) =>
    send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1, modifiers });
  const press = (at, modifiers = 0) => button('mousePressed', at, modifiers);
  const release = (at, modifiers = 0) => button('mouseReleased', at, modifiers);
  const click = async (at, modifiers = 0) => {
    await move(at, modifiers);
    await press(at, modifiers);
    await release(at, modifiers);
  };
  const wheel = (at, deltaX = 0, deltaY = 0) =>
    send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...at, deltaX, deltaY });
  return { move, press, release, wheel, click: at => click(at), optionClick: at => click(at, 1) };
}

export const captureViewerEvents = `
  window.__replaying = false;
  {
    const EventSource = window.EventSource;
    window.EventSource = class extends EventSource {
      constructor(...args) {
        super(...args);
        if (new URL(args[0], location.href).pathname !== '/events') return;
        window.__events = this;
        this.addEventListener('message', event => {
          if (window.__replaying && event.isTrusted) event.stopImmediatePropagation();
        });
      }
    };
  }
`;

export function stateReplay(evaluate) {
  const dispatch = (update, after = '') => evaluate(`{
    const state = structuredClone(window.__stable);
    state.version = __store.st.version + 1;
    (${update})(state);
    __events.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'state', state }) }));
    ${after}
  }`);
  return {
    begin() {
      return evaluate('window.__stable = structuredClone(__store.st); window.__replaying = true');
    },
    replay(update = () => {}) {
      return dispatch(update);
    },
    insets(update) {
      return dispatch(`state => (${update})(state.focus.deviceInsets.values)`);
    },
    end() {
      return dispatch(() => {}, '__store.st.version = window.__stable.version; window.__replaying = false; delete window.__stable;');
    },
  };
}
