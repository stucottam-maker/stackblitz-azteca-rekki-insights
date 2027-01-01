import Stripe from "stripe";
import { serviceSupabase } from "../../../lib/serverAuth";
import { accessExpiry } from "../../../lib/subscription";

export async function POST(request: Request) {
  const live = process.env.VERCEL_ENV === "production";
  const key = live ? process.env.STRIPE_SECRET_KEY : process.env.STRIPE_TEST_SECRET_KEY;
  const secret = live ? process.env.STRIPE_WEBHOOK_SECRET : process.env.STRIPE_TEST_WEBHOOK_SECRET;
  const configured = live ? process.env.STRIPE_PRICE_IDS?.split(",") ?? [] : [
    process.env.STRIPE_TEST_PRICE_STARTER,
    process.env.STRIPE_TEST_PRICE_PROFESSIONAL,
    process.env.STRIPE_TEST_PRICE_GROUP,
  ];
  const prices = new Set<string>();
  for (const id of configured) {
    if (id?.trim().startsWith("price_")) prices.add(id.trim());
  }
  if (!key?.startsWith(live ? "sk_live_" : "sk_test_") || !secret?.startsWith("whsec_") || !prices.size)
    return new Response(null, { status: 503 });

  const stripe = new Stripe(key, { timeout: 8000 });
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await request.text(), request.headers.get("stripe-signature") || "", secret);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (event.livemode !== live || event.account || event.context) return new Response(null, { status: 400 });
  const object = event.data.object;
  // Payment retries may arrive before a subscription update. Never infer
  // eligibility from an invoice alone, reconcile against current subscriptions.
  const invoiceEvent = event.type === "invoice.paid" || event.type === "invoice.payment_failed"
    || event.type === "invoice.payment_succeeded";
  if (object.object !== "subscription" && !(invoiceEvent && object.object === "invoice")) {
    return new Response(null, { status: 204 });
  }
  if (!object.customer) return new Response(null, { status: 204 });
  const customer = typeof object.customer === "string" ? object.customer : object.customer.id;
  // Only operator-verified links can confer access. Never trust email or checkout metadata.
  const { data: link, error } = await serviceSupabase.from("billing_access")
    .select("organisation_id,revision,valid_until").eq("customer_id", customer).maybeSingle();
  if (error || !link) return new Response(null, { status: 503 });

  // Re-read current state even on retries or out-of-order cancellation events.
  let until = 0;
  try {
    for await (const subscription of stripe.subscriptions.list({ customer, status: "all", limit: 100 })) {
      if (subscription.items.has_more) return new Response(null, { status: 503 });
      until = Math.max(until, accessExpiry(subscription, prices));
    }
  } catch {
    return new Response(null, { status: 503 });
  }
  // Repeated delivery of an already reconciled state needs no new revision.
  if (Date.parse(link.valid_until ?? "") === until * 1000) return new Response(null, { status: 204 });
  const { data, error: conflict } = await serviceSupabase.from("billing_access")
    .update({ valid_until: new Date(until * 1000).toISOString(), revision: link.revision + 1 })
    .eq("organisation_id", link.organisation_id).eq("customer_id", customer)
    .eq("revision", link.revision).select("revision").single();
  return new Response(null, { status: conflict || !data ? 503 : 204 });
}
