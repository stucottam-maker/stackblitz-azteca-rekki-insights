// Only unambiguous pack sizes may convert an invoice price into a recipe cost.
const factors = new Map<string, [string, number]>();
function register(family: string, scale: number, aliases: string) {
  for (const unit of aliases.split(" ")) factors.set(unit, [family, scale]);
}
register("weight", 1000, "kg kilogram kilograms");
register("weight", 1, "g gram grams");
register("volume", 1000, "l ltr litre litres liter liters");
register("volume", 1, "ml millilitre millilitres milliliter milliliters");
register("count", 1, "unit units unt each ea piece pieces");
register("portion", 1, "portion portions");
register("can", 1, "can cans");
register("head", 1, "head heads");
register("bunch", 1, "bunch bunches");

function size(label: string): [string, number] | null {
  const match = label.match(/^(?:(\d+)\s*[×x]\s*)?(?:(\d+(?:\.\d+)?)\s*)?([a-z]+)$/);
  if (!match || (match[1] && !match[2])) return null;
  const unit = factors.get(match[3]);
  if (!unit) return null;
  const scale = Number(match[1] ?? 1) * Number(match[2] ?? 1) * unit[1];
  return scale > 0 && Number.isFinite(scale) ? [unit[0], scale] : null;
}

export function convertQuantity(quantity: number, fromUnit?: string | null, toUnit?: string | null) {
  if (!Number.isFinite(quantity) || quantity <= 0) return null;
  const from = fromUnit?.trim().toLowerCase();
  const to = toUnit?.trim().toLowerCase();
  if (!from || !to) return null;
  const source = size(from);
  const target = size(to);
  if (!source || !target) return from === to && /^[a-z]+$/.test(from) ? quantity : null;
  if (source[0] !== target[0]) return null;
  const result = quantity * source[1] / target[1];
  return Number.isFinite(result) && result > 0 ? result : null;
}

export function completeRecipeCost(costs: (number | null)[]) {
  if (!costs.length) return null;
  let total = 0;
  for (const cost of costs) {
    if (cost === null || !Number.isFinite(cost) || cost < 0) return null;
    total += cost;
  }
  return Number.isFinite(total) ? total : null;
}
