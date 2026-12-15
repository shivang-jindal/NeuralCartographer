/**
 * Resolves data-encoding colours from the design tokens in tokens.css.
 *
 * The generator map needs concrete colour values (it interpolates between
 * stops and paints hundreds of cells), so it reads the CSS custom properties
 * once and caches them. Tokens remain the single source of truth.
 */

const cache = new Map<string, string>();

export function tokenColor(name: string): string {
  const cached = cache.get(name);
  if (cached) return cached;
  if (typeof window === 'undefined') return '';
  const value = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (value) cache.set(name, value);
  return value;
}

export function tokenColors(names: readonly string[]): string[] {
  return names.map(tokenColor);
}
