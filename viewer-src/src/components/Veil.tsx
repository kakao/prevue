import { useState, type AnimationEvent } from 'react';

export function useVeil(shown: boolean, ready: boolean): ['wait' | 'clear' | undefined, (e: AnimationEvent) => void] {
  const [on, setOn] = useState(false);
  if (shown && !ready && !on) setOn(true);
  if (!shown && on) setOn(false);
  const settle = (e: AnimationEvent) => { if (ready && e.animationName === 'gveil-in') setOn(false); };
  return [on ? (ready ? 'clear' : 'wait') : undefined, settle];
}
