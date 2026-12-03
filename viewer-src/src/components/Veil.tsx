import { useState } from 'react';

export function useVeil(shown: boolean, ready: boolean): ['wait' | 'clear' | undefined, (e: { animationName: string }) => void] {
  const [on, setOn] = useState(false);
  if (shown && !ready && !on) setOn(true);
  if (!shown && on) setOn(false);
  const settle = (e: { animationName: string }) => { if (ready && e.animationName === 'gveil-in') setOn(false); };
  return [on ? (ready ? 'clear' : 'wait') : undefined, settle];
}
