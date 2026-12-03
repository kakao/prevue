export function moduleOf(m: string | null | undefined): string {
  const parts = (m || '').split(':').filter(Boolean);
  while (parts.length > 1 && (parts.at(-1) === 'impl' || parts.at(-1) === 'api')) parts.pop();
  return parts.join('/');
}
