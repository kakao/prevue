export const STILL_MS = 40;

export const still = (movedAt: number, now: number) => movedAt > 0 && now - movedAt > STILL_MS;
