let lastInput: 'key' | 'pointer' = 'pointer';

export function watchInput(signal: AbortSignal) {
  lastInput = 'pointer';
  addEventListener('keydown', () => { lastInput = 'key'; }, { capture: true, signal });
  addEventListener('pointerdown', () => { lastInput = 'pointer'; }, { capture: true, signal });
}

export const lastInputWasKey = () => lastInput === 'key';
