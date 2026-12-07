let lastInput: 'key' | 'pointer' = 'pointer';
addEventListener('keydown', () => { lastInput = 'key'; }, true);
addEventListener('pointerdown', () => { lastInput = 'pointer'; }, true);

export const lastInputWasKey = () => lastInput === 'key';
