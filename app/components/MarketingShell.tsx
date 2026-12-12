import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

export function MarketingIcon({ name, size = 24 }: { name: string; size?: number }) {
  const strokes: Record<string, ReactNode> = {
    cart: <><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/><path d="M2 4h3l3 12h11l3-9H6"/></>,
    file: <><path d="M6 2h8l5 5v15H6z"/><path d="M14 2v6h5M9 12h7M9 16h7"/></>,
    stock: <><path d="M3 8l9-5 9 5-9 5-9-5ZM3 8v9l9 5 9-5V8M12 13v9M7 6l10 5"/></>,
    book: <><path d="M12 6c-2.6-1.7-6.1-1.8-9-1v14c2.9-.8 6.4-.7 9 1 2.6-1.7 6.1-1.8 9-1V5c-2.9-.8-6.4-.7-9 1ZM12 6v14M6 9h3M15 9h3"/></>,
    shield: <><path d="M12 2 21 6v6c0 5.4-3.5 8.6-9 10-5.5-1.4-9-4.6-9-10V6l9-4Z"/><path d="m8 12 3 3 5-6"/></>,
    chart: <><path d="M4 20h16M6 17v-5M12 17V7M18 17V3"/></>,
    team: <><circle cx="9" cy="8" r="4"/><path d="M2 21v-2a7 7 0 0 1 14 0v2H2ZM17 5a4 4 0 0 1 0 7M17 15a6 6 0 0 1 5 6"/></>,
    play: <><circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4V8Z"/></>,
    store: <><path d="M3 10 5 3h14l2 7-2 3H5l-2-3ZM5 13v8h14v-8M9 21v-6h6"/></>,
    arrow: <><path d="M4 12h16m-7-7 7 7-7 7"/></>,
    check: <path d="m4 12 5 5L20 6"/>,
    spark: <><path d="m12 2 2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2L12 2Z"/></>,
    message: <><path d="M4 4h16v12H8l-4 4V4Z"/><path d="M8 8h8M8 12h5"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M7 14h3M14 14h3M7 18h3"/></>,
    swap: <><path d="M4 7h13l-3-3M20 17H7l3 3M17 4l3 3-3 3M7 14l-3 3 3 3"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{strokes[name] || strokes.spark}</svg>;
}

export function MarketingShell({
  children,
  active,
  legalOnly = false,
}: {
  children: ReactNode;
  active?: "pricing" | "features" | "about" | "connect";
  legalOnly?: boolean;
}) {
  // Public business contact numbers only. Hide links until explicitly configured.
  const phone = process.env.NEXT_PUBLIC_KOMMEE_CONTACT_PHONE || "";
  const whatsapp = process.env.NEXT_PUBLIC_KOMMEE_WHATSAPP_PHONE || "";
  const phoneValid = /^\+[1-9]\d{7,14}$/.test(phone);
  const whatsappValid = /^\+[1-9]\d{7,14}$/.test(whatsapp);
  return (
    <div className={`km-site${legalOnly ? " km-legal-site" : ""}`}>
      <header className="km-header">
        <div className="km-container km-header-inner">
          {legalOnly ? (
            <div className="km-logo" aria-label="Kommee">
              <Image src="/kommee-icon.svg" alt="" width={38} height={38} unoptimized />
              <span>kommee<span className="km-dot">.</span></span>
            </div>
          ) : (
          <Link className="km-logo" href="/welcome" aria-label="Kommee home">
            <Image src="/kommee-icon.svg" alt="" width={38} height={38} unoptimized />
            <span>kommee<span className="km-dot">.</span></span>
          </Link>
          )}
          {legalOnly ? (
            <nav className="km-legal-header-nav" aria-label="Legal navigation">
              <Link href="/privacy-policy">Privacy</Link>
              <Link href="/delete-account">Account deletion</Link>
            </nav>
          ) : (<>
          <nav className="km-nav" aria-label="Main navigation">
            <Link className={active === "features" ? "km-current" : ""} href="/#features">Features</Link>
            <Link className={active === "pricing" ? "km-current" : ""} href="/pricing">Pricing</Link>
            <Link href="/#teams">For teams</Link>
            <Link className={active === "connect" ? "km-current" : ""} href="/connect">Connect</Link>
            <Link className={active === "about" ? "km-current" : ""} href="/#about">About</Link>
          </nav>
          <div className="km-header-actions">
            <a className="km-header-login" href="/login">Log in</a>
            <Link className="km-btn km-btn-accent km-header-get" href="/join">Get started</Link>
          </div>

          <details className="km-mobile-menu">
            <summary aria-label="Open menu">
              <span />
              <span />
              <span />
            </summary>
            <nav aria-label="Mobile navigation">
              <Link href="/welcome#features">Features</Link>
              <Link href="/pricing">Pricing</Link>
              <Link href="/welcome#teams">For teams</Link>
              <Link href="/connect">Kommee Connect</Link>
              <Link href="/welcome#about">About</Link>
              <Link href="/contact">Request a free demo</Link>
              <Link className="km-mobile-menu-primary" href="/join">Get started</Link>
              <a href="/login">Log in</a>
            </nav>
          </details>
          </>)}
        </div>
      </header>
      {children}
      <footer className="km-footer" style={!legalOnly && whatsappValid ? {paddingBottom: "100px"} : undefined}>
        <div className="km-container km-footer-inner">
          <div><strong>kommee<span className="km-dot">.</span></strong><span>Your kitchen’s right hand.</span></div>
          {!legalOnly && <nav aria-label="Footer navigation">
            <Link href="/contact">Contact us</Link><Link href="/pricing">Pricing</Link><Link href="/connect">Kommee Connect</Link><Link href="/demo">Explore demo</Link><Link href="/join">Join a kitchen</Link><a href="/login">Log in</a>
            {phoneValid && <a href={`tel:${phone}`}>Call {phone}</a>}
            {whatsappValid && <a href={`https://wa.me/${whatsapp.slice(1)}`} target="_blank" rel="noopener noreferrer">WhatsApp us</a>}
            <a href="https://www.instagram.com/getkommee/" target="_blank" rel="noopener noreferrer">Instagram @getkommee</a>
          </nav>}
          <nav aria-label="Legal"><Link href="/privacy-policy">Privacy policy</Link><Link href="/delete-account">Delete account</Link></nav>
          <small>© 2026 Kommee. Built for hospitality.</small>
        </div>
      </footer>
      {!legalOnly && whatsappValid && <a href={`https://wa.me/${whatsapp.slice(1)}`} target="_blank" rel="noopener noreferrer" aria-label="Chat with Kommee on WhatsApp" style={{position:"fixed",bottom:"max(16px, env(safe-area-inset-bottom))",right:16,zIndex:20,display:"inline-flex",alignItems:"center",gap:8,minHeight:48,padding:"10px 16px",borderRadius:30,background:"#315C46",color:"#F7F5ED",border:"2px solid #A9C9B4",boxShadow:"0 4px 16px #0002",textDecoration:"none"}}><MarketingIcon name="message" size={20}/> WhatsApp</a>}
    </div>
  );
}
