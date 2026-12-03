/** Convert a supplier pack description to its total kg or litres. */
export function measure(value?: string | null): { amount: number; unit: 'kg' | 'L' } | null {
  const text = (value ?? '').toLowerCase().replace(/×/g, 'x').trim();
  const pattern = /(?:^|[^\d.,])(?:(\d+)\s*x\s*)?(\d+(?:[.,]\d+)?)\s*(kilograms?|kg|grams?|g|litres?|liters?|ltr|ml|l)\b(?:\s*x\s*(\d+))?/g;
  const matches = Array.from(text.matchAll(pattern));
  if (matches.length !== 1) return null;
  const match = matches[0];
  const [, prefixCount, quantity, unit, suffixCount] = match;
  if (prefixCount && suffixCount) return null;
  // An unmatched multiplier is ambiguous (for example, 2 x 3 x 500g).
  const outside = text.slice(0, match.index) + ' ' + text.slice((match.index ?? 0) + match[0].length);
  if (/\d\s*x\s*\d|\d\s*x\s*$|^\s*x\s*\d/.test(outside)) return null;
  // A comma followed by three digits may be a thousands separator. Do not guess.
  if (/^[1-9]\d*,\d{3}$/.test(quantity)) return null;
  const count = Number(prefixCount ?? suffixCount ?? '1');
  const amount = count * Number(quantity.replace(',', '.'));
  if (!Number.isSafeInteger(count) || count < 1 || !Number.isFinite(amount) || amount <= 0) return null;
  if (/^(kg|kilograms?)$/.test(unit)) return { amount, unit: 'kg' };
  if (/^(g|grams?)$/.test(unit)) return { amount: amount / 1000, unit: 'kg' };
  if (/^(l|ltr|litres?|liters?)$/.test(unit)) return { amount, unit: 'L' };
  return { amount: amount / 1000, unit: 'L' };
}
