export function hashmod(str: string, mod: number): number {
  const hash = [...str].map(c => c.charCodeAt(0)).reduce((h, c) => c + (h << 5) - h, 0);
  return Math.abs(hash) % mod;
}

export function requireNonNull<T>(value: T): NonNullable<T> {
  if (value === null || value === undefined)
    throw new Error("Expected a non-null value");
  return value;
}
