import { query as pageQuery } from '../runtime/access';
import { bonesOf, CHIP, frameSize, NEUTRAL, roomOf } from './form';

declare const __PREP_HTML__: string;

const PHASES = ['project', 'environment', 'render', 'drawn'];
const query = pageQuery();
if (query.has('prepare') && location.hash !== '#ready') {
  document.documentElement.classList.add('preparation-cover');
  document.body.classList.add('preparing');

  const phase = query.get('phase') || 'environment';
  const started = Number(query.get('started') || Date.now());
  const id = query.get('id') || '';
  const lang = (query.get('lang') || '').split('-')[0].toLowerCase();

  const host = document.createElement('section');
  host.id = 'preparation';
  host.dataset.screen = 'loading';
  host.dataset.phase = phase === 'drawn' ? 'render' : phase;
  host.dataset.still = 'true';
  host.dataset.theme = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  host.dataset.reduced = String(matchMedia('(prefers-reduced-motion: reduce)').matches);
  host.innerHTML = __PREP_HTML__;

  const size = phase === 'project' ? CHIP : frameSize(NEUTRAL, roomOf({ width: innerWidth, height: innerHeight }));
  host.style.setProperty('--frame-w', `${size.width}px`);
  host.style.setProperty('--frame-h', `${size.height}px`);
  const bones = host.querySelectorAll<HTMLElement>('.prep-bones i');
  bonesOf(null).forEach(({ box: [x, y, w, h, r], off }, i) => {
    const bone = bones[i];
    if (!bone) return;
    for (const [key, value] of Object.entries({ x, y, w, h, r })) bone.style.setProperty(`--${key}`, String(value));
    bone.dataset.off = String(off);
  });

  const step = PHASES.indexOf(phase);
  host.querySelectorAll<HTMLElement>('.prep-dots i').forEach((dot, i) => { dot.dataset.on = String(i <= step); });
  const elapsedMs = Math.max(0, Date.now() - started);
  const clockEl = host.querySelector('#clock');
  if (clockEl) clockEl.textContent = `${Math.floor(elapsedMs / 1000)}${lang === 'ko' ? '초' : 's'}`;

  const spinToken = getComputedStyle(document.documentElement).getPropertyValue('--duration-long3').trim();
  const spinMatch = /^([\d.]+)(ms|s)$/.exec(spinToken);
  const spinMs = spinMatch ? parseFloat(spinMatch[1]) * (spinMatch[2] === 's' ? 1000 : 1) : 600;
  if (spinMs > 0) host.style.setProperty('--spin-offset', `${-(elapsedMs % spinMs)}ms`);

  try {
    const handoff = JSON.parse(window.name || '');
    if (handoff && handoff.id === id) {
      window.name = '';
      const headline = host.querySelector('#headline');
      const detail = host.querySelector('#detail');
      const now = host.querySelector('#now');
      if (headline && typeof handoff.headline === 'string') headline.textContent = handoff.headline;
      if (detail && typeof handoff.detail === 'string') detail.textContent = handoff.detail;
      if (now && typeof handoff.now === 'string') now.textContent = handoff.now;
    }
  } catch {}

  document.body.append(host);
}
