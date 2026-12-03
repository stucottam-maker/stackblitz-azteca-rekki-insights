import Link from "next/link";
import { MarketingShell, MarketingIcon } from "../components/MarketingShell";

export const metadata = {
  title: "Kommee Connect | Your team. In sync.",
  description: "Kommee Connect is the communication hub for hospitality teams — messaging, rotas, shift swaps, leave, announcements and onboarding in one connected place.",
};

const features = [
  {
    icon: "message",
    title: "Team messaging",
    copy: "Keep kitchen, front of house and management conversations in the right place.",
  },
  {
    icon: "calendar",
    title: "Rotas & shifts",
    copy: "Give every team member a clear view of their rota, changes and upcoming shifts.",
  },
  {
    icon: "swap",
    title: "Shift swaps",
    copy: "Make cover requests and shift changes easier to manage without a maze of group chats.",
  },
  {
    icon: "bell",
    title: "Announcements",
    copy: "Share service notes, updates and important messages with the whole team or one department.",
  },
  {
    icon: "team",
    title: "People & onboarding",
    copy: "Bring staff details, onboarding and team access into the same Kommee ecosystem.",
  },
  {
    icon: "check",
    title: "Availability & leave",
    copy: "Let people share availability and request time off from one simple place.",
  },
];

export default function ConnectPage() {
  return (
    <MarketingShell active="connect">
      <main className="km-connect-main">
        <section className="km-connect-hero">
          <div className="km-container km-connect-hero-grid">
            <div className="km-connect-copy">
              <span className="km-connect-badge">COMING SOON</span>
              <p className="km-eyebrow">KOMMEE CONNECT</p>
              <h1>Your team.<br />In sync<span className="km-dot">.</span></h1>
              <p className="km-connect-lead">
                The communication hub for hospitality teams. Messaging, rotas, shift swaps,
                leave and announcements, connected to the same restaurant and people you
                already manage in Kommee.
              </p>
              <div className="km-connect-actions">
                <Link className="km-btn km-btn-accent" href="/join">
                  Get started with Kommee <MarketingIcon name="arrow" size={18} />
                </Link>
                <Link className="km-btn km-btn-outline" href="/demo">
                  Explore Kommee
                </Link>
              </div>
              <p className="km-connect-note">Kommee runs your restaurant. Kommee Connect connects your people.</p>
            </div>

            <div className="km-connect-preview" aria-label="Illustrative Kommee Connect team communication preview">
              <div className="km-connect-phone">
                <div className="km-connect-phone-head">
                  <div>
                    <strong>Connect</strong>
                    <span>Your Restaurant</span>
                  </div>
                  <span className="km-connect-live">● 12 online</span>
                </div>
                <div className="km-connect-channel"># kitchen</div>
                <div className="km-connect-message">
                  <span className="km-connect-avatar">JN</span>
                  <div><strong>Jake</strong><p>Prep handover is done. Low on coriander for tonight.</p></div>
                </div>
                <div className="km-connect-message">
                  <span className="km-connect-avatar km-connect-avatar-alt">SC</span>
                  <div><strong>Stu</strong><p>Got it. I&apos;ve added it to tomorrow&apos;s order.</p></div>
                </div>
                <div className="km-connect-shift">
                  <MarketingIcon name="calendar" size={20} />
                  <div><strong>Today&apos;s rota</strong><span>Kitchen · 5 on shift</span></div>
                  <span>›</span>
                </div>
                <div className="km-connect-compose">Message #kitchen <span>＋</span></div>
              </div>
            </div>
          </div>
        </section>

        <section className="km-connect-principle">
          <div className="km-container km-connect-principle-grid">
            <div>
              <p className="km-eyebrow">ONE ECOSYSTEM</p>
              <h2>Two focused apps.<br />One connected team<span className="km-dot">.</span></h2>
            </div>
            <div className="km-connect-products">
              <article>
                <span className="km-connect-product-label">KOMMEE</span>
                <h3>Run your restaurant</h3>
                <p>Invoices, purchasing, stock, recipes, compliance, reporting and management.</p>
              </article>
              <span className="km-connect-plus">＋</span>
              <article className="km-connect-product-connect">
                <span className="km-connect-product-label">KOMMEE CONNECT</span>
                <h3>Connect your people</h3>
                <p>Conversations, rotas, availability, shift swaps, announcements and onboarding.</p>
              </article>
            </div>
          </div>
        </section>

        <section className="km-connect-features">
          <div className="km-container">
            <div className="km-connect-section-head">
              <p className="km-eyebrow">BUILT FOR HOSPITALITY</p>
              <h2>Less chat chaos.<br />More useful communication<span className="km-dot">.</span></h2>
              <p>Think team chat, built around the way restaurants actually work.</p>
            </div>
            <div className="km-connect-feature-grid">
              {features.map((feature) => (
                <article key={feature.title} className="km-connect-feature-card">
                  <span className="km-connect-feature-icon"><MarketingIcon name={feature.icon} size={25} /></span>
                  <h3>{feature.title}</h3>
                  <p>{feature.copy}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="km-connect-roadmap">
          <div className="km-container km-connect-roadmap-inner">
            <div>
              <span className="km-connect-badge km-connect-badge-light">IN DEVELOPMENT</span>
              <h2>Connect is coming after Kommee 1.0<span className="km-dot">.</span></h2>
              <p>
                We&apos;re keeping the first Kommee release focused and dependable, then Connect
                will extend the same accounts, restaurants, permissions and people into a dedicated
                team experience.
              </p>
            </div>
            <Link href="/join" className="km-btn km-btn-accent">
              Start with Kommee <MarketingIcon name="arrow" size={18} />
            </Link>
          </div>
        </section>
      </main>
    </MarketingShell>
  );
}
