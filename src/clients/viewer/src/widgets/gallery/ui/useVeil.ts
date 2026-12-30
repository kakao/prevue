import { useState, type AnimationEvent } from 'react';

export function useVeil(shown: boolean, ready: boolean): ['wait' | 'clear' | undefined, (e: AnimationEvent) => void, () => void] {
  const [on, setOn] = useState(false);
  if (shown && !ready && !on) setOn(true);
  if (!shown && on) setOn(false);
  const clear = () => { if (ready && on) setOn(false); };
  const settle = (e: AnimationEvent) => { if (e.animationName === 'gveil-in') clear(); };
  return [on ? (ready ? 'clear' : 'wait') : undefined, settle, clear];
}
