export * from 'prevue/api-original';
import { connect as subscribe, get } from 'prevue/api-original';
import { request } from 'prevue/access.js';
import { picture } from 'prevue/pictures.js';

window.__picture = picture;
const native = window.fetch;
window.fetch = async (url, options) => {
  if (typeof url !== 'string' || !url.startsWith('/')) return native(url, options);
  if (options?.method === 'POST') return request({ method: 'POST', path: url, body: JSON.parse(options.body || '{}') });
  return get(url);
};

export function connect(handlers) {
  const events = new EventTarget();
  if (Array.isArray(window.__events)) window.__events.push(events);
  else window.__events = events;
  const receive = event => handlers.state(JSON.parse(event.data).state);
  events.addEventListener('message', receive);
  events.addEventListener('error', handlers.error);
  const stop = subscribe({ ...handlers, state(state) {
    window.__boot = state.boot;
    if (!window.__replaying) handlers.state(state);
  } });
  return () => {
    stop();
    events.removeEventListener('message', receive);
    events.removeEventListener('error', handlers.error);
  };
}
