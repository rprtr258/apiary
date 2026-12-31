// Mousetrap reads which on keydown. Synthetic events don't derive it from key.
export function keyCode(key: string): number {
  const codes: Record<string, number> = {Enter: 13, Escape: 27, ArrowUp: 38, ArrowDown: 40};
  return codes[key] ?? key.toUpperCase().charCodeAt(0);
}
