import type Stripe from "stripe";

export function accessExpiry(subscription: Stripe.Subscription, prices: Set<string>) {
  if (subscription.pause_collection || !["active", "trialing"].includes(subscription.status)) return 0;
  const end = Math.max(0, ...subscription.items.data
    .filter(item => prices.has(item.price.id) && item.price.recurring && (item.quantity ?? 1) > 0)
    .map(item => item.current_period_end));
  return Math.min(end, subscription.cancel_at ?? end,
    subscription.status === "trialing" ? subscription.trial_end ?? 0 : end);
}
