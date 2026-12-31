type ClassValue = string | false | null | undefined | Record<string, boolean>;

/** Small class-name joiner; keeps conditional Tailwind strings readable. */
export function cn(...values: ClassValue[]): string {
  const parts: string[] = [];
  for (const value of values) {
    if (!value) continue;
    if (typeof value === 'string') {
      parts.push(value);
    } else {
      for (const [key, on] of Object.entries(value)) {
        if (on) parts.push(key);
      }
    }
  }
  return parts.join(' ');
}
