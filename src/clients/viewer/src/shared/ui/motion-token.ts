export const motionToken = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export const motionMs = (name: string) => {
  const parts = /^([\d.]+)(ms|s)$/.exec(motionToken(name));
  return parts ? parseFloat(parts[1]) * (parts[2] === 's' ? 1000 : 1) : 0;
};
