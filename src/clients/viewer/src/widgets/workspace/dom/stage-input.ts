import type { DeviceInput } from '../model/device-input';

type Pan = (dx: number, dy: number) => void;
export type StageCommands = {
  shown(): boolean;
  interactive(): boolean;
  moving(): boolean;
  settle(): boolean;
  zoomed(): boolean;
  toDevice(event: MouseEvent): [number, number];
  hover(event: MouseEvent | null): void;
  pick(event: MouseEvent): void;
  dismissPick(): void;
  startPan(): Pan;
  pan: Pan;
  zoom(factor: number, x: number, y: number): void;
  wheel(event: WheelEvent): void;
};

const PAN_SLOP = 3;
const typing = (target: HTMLElement | null) => !!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

export function connectStageInput({ stage, wrap }: { stage: HTMLElement; wrap: HTMLElement }, device: DeviceInput, commands: StageCommands, signal: AbortSignal) {
  let held: AbortController | null = null, spaceHeld = false, panned = false;

  function endHold() {
    held?.abort();
    held = null;
    stage.classList.remove('panning');
  }
  function hold(move: (event: MouseEvent) => void, up?: (event: MouseEvent) => void) {
    endHold();
    held = new AbortController();
    const whileHeld = { signal: AbortSignal.any([signal, held.signal]) };
    addEventListener('mousemove', move, whileHeld);
    addEventListener('mouseup', event => { endHold(); up?.(event); }, whileHeld);
  }
  function press(event: MouseEvent, at: [number, number]) {
    event.preventDefault();
    commands.dismissPick();
    device.press(...at);
    hold(move => device.drag(...commands.toDevice(move)), up => device.release(...commands.toDevice(up)));
  }
  function pan(event: MouseEvent) {
    event.preventDefault();
    const { clientX, clientY } = event, move = commands.startPan();
    hold(next => {
      const dx = next.clientX - clientX, dy = next.clientY - clientY;
      if (Math.abs(dx) + Math.abs(dy) > PAN_SLOP) panned = true;
      move(dx, dy);
    });
    stage.classList.add('panning');
  }
  function releaseSpace() {
    spaceHeld = false;
    stage.classList.remove('grab');
  }

  stage.addEventListener('mousemove', commands.hover, { signal });
  stage.addEventListener('mouseleave', () => commands.hover(null), { signal });
  stage.addEventListener('mousedown', event => {
    if (event.button !== 0) return;
    const at = commands.toDevice(event), touches = commands.interactive() && !event.altKey;
    if (commands.moving() && (spaceHeld || !touches || !commands.settle())) return;
    if (spaceHeld || (!commands.interactive() && commands.zoomed() && !event.altKey)) pan(event);
    else if (touches) press(event, at);
  }, { signal });
  stage.addEventListener('click', event => {
    if (commands.moving()) return;
    if (panned) { panned = false; return; }
    if (!commands.interactive() || event.altKey) commands.pick(event);
  }, { signal });
  wrap.addEventListener('wheel', event => {
    if (!commands.shown()) return;
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      commands.zoom(Math.exp(-event.deltaY * 0.01), event.clientX, event.clientY);
    } else if (commands.interactive()) {
      event.preventDefault();
      if (commands.moving()) return;
      commands.dismissPick();
      commands.wheel(event);
    } else if (commands.zoomed()) {
      event.preventDefault();
      commands.pan(-event.deltaX, -event.deltaY);
    }
  }, { passive: false, signal });
  addEventListener('keydown', event => {
    const target = event.target as HTMLElement | null;
    if (event.code !== 'Space' || !commands.shown() || typing(target) || target?.closest?.('button, [role=button]')) return;
    event.preventDefault();
    if (spaceHeld) return;
    spaceHeld = true;
    stage.classList.add('grab');
  }, { signal });
  addEventListener('keyup', event => { if (event.code === 'Space') releaseSpace(); }, { signal });
  addEventListener('blur', () => { releaseSpace(); device.letGo(); }, { signal });
}
