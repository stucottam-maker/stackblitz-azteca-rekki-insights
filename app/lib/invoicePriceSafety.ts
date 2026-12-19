// Pure validation shared by inbound price updates. Invoice data is untrusted.
export function numberOrNull(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !value.trim()) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function validPriceDate(value: unknown, today = new Date().toISOString().slice(0, 10)): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  return value <= today ? value : null;
}

export function validPriceUnit(value: unknown): string | null {
  return typeof value === 'string' && value.trim() && value.length <= 100 && !/[\x00-\x1f\x7f]/.test(value) ? value.trim() : null;
}

export function evaluateInvoiceLinePrice(item: { quantity: unknown; unitPrice: unknown; total: unknown; priceUnit: unknown }, priceDate: string | null) {
  const quantity = numberOrNull(item.quantity);
  const unitPrice = numberOrNull(item.unitPrice);
  const lineTotal = numberOrNull(item.total);
  const priceUnit = validPriceUnit(item.priceUnit);
  const extractedPrice = unitPrice ?? (lineTotal !== null && quantity !== null && quantity > 0 ? lineTotal / quantity : null);
  // Invalid supplied numbers are not equivalent to genuinely absent numbers.
  const absent = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && !v.trim());
  const usableInputs = (unitPrice !== null || absent(item.unitPrice)) && (lineTotal !== null || absent(item.total));
  const consistentTotal = unitPrice === null || lineTotal === null || quantity === null ||
    Math.abs(unitPrice * quantity - lineTotal) <= Math.max(0.02, Math.abs(lineTotal) * 0.01);
  const latestPrice = priceDate && priceUnit && usableInputs && extractedPrice !== null && Number.isFinite(extractedPrice) && extractedPrice > 0 &&
    quantity !== null && quantity > 0 && consistentTotal ? extractedPrice : null;
  return { quantity, unitPrice, lineTotal, priceUnit, latestPrice };
}
