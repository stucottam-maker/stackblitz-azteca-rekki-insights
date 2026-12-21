import Stripe from "stripe";
import { serviceSupabase } from "../../../lib/serverAuth";
import { accessExpiry } from "../../../lib/subscription";

export async function POST(request: Request) {
  const key = process.env.STRIPE_SECRET_KEY;
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const prices = new Set(process.env.STRIPE_PRICE_IDS?.split(",").map(id => id.trim()).filter(Boolean));
  const live = process.env.VERCEL_ENV === "production";
  if (!key?.startsWith(live ? "sk_live_" : "sk_test_") || !secret || !prices.size)
    return new Response(null, { status: 503 });

  const stripe = new Stripe(key, { timeout: 8000 });
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await request.text(), request.headers.get("stripe-signature") || "", secret);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (event.livemode !== live || event.account) return new Response(null, { status: 400 });
  const object = event.data.object;
  if (object.object !== "subscription") return new Response(null, { status: 204 });
  const customer = typeof object.customer === "string" ? object.customer : object.customer.id;
  // Only operator-verified links can confer access. Never trust email or checkout metadata.
  const { data: link, error } = await serviceSupabase.from("billing_access")
    .select("organisation_id,revision").eq("customer_id", customer).maybeSingle();
  if (error || !link) return new Response(null, { status: 503 });

  // Re-read current state even on retries or out-of-order cancellation events.
  let until = 0;
  for await (const subscription of stripe.subscriptions.list({ customer, status: "all", limit: 100 })) {
    until = Math.max(until, accessExpiry(subscription, prices));
  }
  const { data, error: conflict } = await serviceSupabase.from("billing_access")
    .update({ valid_until: new Date(until * 1000).toISOString(), revision: link.revision + 1 })
    .eq("organisation_id", link.organisation_id).eq("customer_id", customer)
    .eq("revision", link.revision).select("revision").single();
  return new Response(null, { status: conflict || !data ? 503 : 204 });
}
