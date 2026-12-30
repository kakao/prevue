import { backNameWidth, centeredTitleLeft, HEADER_GAP, BACK_MIN, panelShift, titleBeside, titleCentered, titleWidth } from '../lib/header-fit';

type HeaderParts = { back: HTMLElement; backName: HTMLElement; title: HTMLElement; name: HTMLElement; fn: HTMLElement; row: HTMLElement; left: HTMLElement; right: HTMLElement; panel: HTMLElement | null };

function placePanel(panel: HTMLElement, left: number, right: number) {
  panel.style.removeProperty('--panel-x');
  const box = panel.getBoundingClientRect(), shift = panelShift(box, { left, right });
  document.body.classList.toggle('panel-low', shift === null);
  if (shift === null) return null;
  if (shift) panel.style.setProperty('--panel-x', `${shift}px`);
  return box.left + shift;
}

function placeTitle(title: HTMLElement, { center, width }: { center: number; width: number }) {
  title.style.setProperty('--ws-left', `${center}px`);
  title.style.setProperty('--ws-max', `${width}px`);
}

function fitHeader({ back, backName, title, name, fn, row, left, right, panel }: HeaderParts) {
  backName.style.maxWidth = '';
  backName.style.display = '';
  title.style.visibility = '';
  const leftEdge = () => Math.max(0, ...[...left.children].map(child => child instanceof HTMLElement && child.offsetParent ? child.getBoundingClientRect().right : 0)) + HEADER_GAP;
  const shorten = (overlap: number) => {
    const width = backNameWidth(backName.offsetWidth, overlap);
    if (width === null) backName.style.display = 'none';
    else backName.style.maxWidth = `${width}px`;
  };
  const tools = panel && !panel.hidden && panel.offsetWidth && document.body.classList.contains('resizing-ui') ? panel : null;
  let panelLeft: number | null = null;
  if (tools) {
    panelLeft = placePanel(tools, back.getBoundingClientRect().left + BACK_MIN + HEADER_GAP, right.getBoundingClientRect().left - HEADER_GAP);
    if (panelLeft !== null && leftEdge() > panelLeft - HEADER_GAP) shorten(leftEdge() - panelLeft + HEADER_GAP);
  } else {
    panel?.style.removeProperty('--panel-x');
    document.body.classList.remove('panel-low');
  }
  const style = getComputedStyle(title);
  if (style.position !== 'absolute') {
    title.style.removeProperty('--ws-left');
    title.style.removeProperty('--ws-max');
    return;
  }
  const origin = row.getBoundingClientRect().left, rowWidth = row.clientWidth;
  const wanted = titleWidth(Math.max(name.scrollWidth, fn.hidden ? 0 : fn.scrollWidth), parseFloat(style.paddingLeft) + parseFloat(style.paddingRight), rowWidth);
  if (tools) {
    const place = titleBeside(wanted, { left: leftEdge() - origin, right: (panelLeft ?? right.getBoundingClientRect().left) - HEADER_GAP - origin });
    if (place) placeTitle(title, place);
    else title.style.visibility = 'hidden';
    return;
  }
  const end = right.offsetLeft - HEADER_GAP, at = centeredTitleLeft(wanted, rowWidth, end);
  if (leftEdge() - origin > at) shorten(leftEdge() - origin - at);
  placeTitle(title, titleCentered(wanted, at, { left: leftEdge() - origin, right: end }));
}

export function watchHeader(title: HTMLElement) {
  const row = title.parentElement!, find = (selector: string) => row.querySelector<HTMLElement>(selector)!;
  const back = find('#back'), panel = document.getElementById('panel');
  const parts = { row, title, back, panel, backName: find('#backName'), name: find('#wsName'), fn: find('#wsFn'), left: back.parentElement!, right: find('#barR') };
  const fit = () => fitHeader(parts);
  fit();
  const observer = new ResizeObserver(fit);
  for (const element of [row, parts.right, panel]) if (element) observer.observe(element);
  row.addEventListener('animationend', fit);
  document.fonts.addEventListener('loadingdone', fit);
  return () => {
    observer.disconnect();
    row.removeEventListener('animationend', fit);
    document.fonts.removeEventListener('loadingdone', fit);
  };
}
