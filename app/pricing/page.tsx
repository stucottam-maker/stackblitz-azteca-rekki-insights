import Link from "next/link";
import { MarketingShell, MarketingIcon } from "../components/MarketingShell";

const plans = [
  {
    name: "Starter",
    price: "£29",
    summary: "The essentials for a smaller independent kitchen.",
    features: ["Invoices and spending", "Stock management", "Recipe records", "Basic reporting", "One kitchen site"],
    checkout: "https://buy.stripe.com/00w9AT9GcbvVdTO8Rxbsc02",
  },
  {
    name: "Professional",
    price: "£59",
    summary: "More control for a busy, growing team.",
    features: ["Everything in Starter", "Orders and suppliers", "Menu and recipe costings", "Compliance checks and logs", "Advanced reports", "Up to three sites"],
    checkout: "https://buy.stripe.com/7sY9AT19G7fF5nic3Jbsc00",
    featured: true,
  },
  {
    name: "Group",
    price: "£119",
    summary: "A clear view across several kitchens and teams.",
    features: ["Everything in Professional", "Multi-site management", "Team access and permissions", "Custom checklists", "Onboarding support", "Integration options"],
    checkout: "https://buy.stripe.com/9B66oH3hObvV5niffVbsc01",
  },
];

export const metadata = {
  title: "Plans & pricing | Kommee",
  description: "Choose a Kommee plan for your kitchen. Start with a 14-day free trial.",
};

export default function PricingPage() {
  return (
    <MarketingShell active="pricing">
      <main className="km-pricing-main">
        <section className="km-container km-pricing-intro">
          <p className="km-eyebrow"><span className="km-kicker-line" /> SIMPLE, FLEXIBLE PRICING</p>
          <h1>A plan for every kind<br className="km-desktop-only" /> of kitchen<span className="km-dot">.</span></h1>
          <p>Whether you run one bustling restaurant or a growing group, choose the Kommee plan that fits your kitchen.</p>
          <div className="km-pricing-note"><MarketingIcon name="spark" size={18} /> 14-day free trial on every plan. Cancel before the trial ends and you won&apos;t be charged.</div>
        </section>

        <section className="km-container km-pricing-grid" aria-label="Kommee subscription plans">
          {plans.map((plan) => (
            <article key={plan.name} className={plan.featured ? "km-plan km-plan-featured" : "km-plan"}>
              {plan.featured && <span className="km-plan-badge">MOST POPULAR</span>}
              <h2>{plan.name}</h2>
              <p className="km-plan-description">{plan.summary}</p>
              <div className="km-plan-price">{plan.price}<span> / month</span></div>
              <p className="km-plan-small">after your 14-day free trial</p>
              <div className="km-plan-divider" />
              <ul>{plan.features.map((feature)=><li key={feature}><MarketingIcon name="check" size={17}/>{feature}</li>)}</ul>
              {process.env.VERCEL_ENV !== "production" ? (
                <p className="km-plan-small">Checkout is disabled in this test environment.</p>
              ) : <a
                className={plan.featured ? "km-btn km-btn-accent km-plan-cta" : "km-btn km-btn-outline km-plan-cta"}
                href={plan.checkout}
              >
                Start 14-day trial <MarketingIcon name="arrow" size={17}/>
              </a>}
            </article>
          ))}
        </section>

        <section className="km-container km-pricing-bottom">
          <div>
            <strong>Want to look around first?</strong>
            <p>Explore the Kommee demo with sample kitchen data before choosing a plan.</p>
          </div>
          <Link href="/demo" className="km-btn km-btn-dark"><MarketingIcon name="play" size={20}/> Explore the demo</Link>
        </section>
      </main>
    </MarketingShell>
  );
}
