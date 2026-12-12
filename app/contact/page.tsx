"use client";

import Link from "next/link";
import type { FormEvent, CSSProperties } from "react";
import { MarketingShell } from "../components/MarketingShell";

const field: CSSProperties = { width: "100%", boxSizing: "border-box", minHeight: 46, padding: "12px", font: "inherit", color: "#203D30", background: "#fff", border: "1px solid #789484", borderRadius: 8 };

export default function ContactPage() {
  function prepareEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? "").trim();
    const subject = "Kommee demo enquiry";
    const body = ["Hello Kommee,", "", "I'd like to discuss Kommee for my restaurant.", "", "Name: " + value("name"), "Restaurant: " + value("restaurant"), "Email: " + value("email"), "Telephone: " + value("phone"), "", value("message")].join("\r\n");
    window.location.href = "mailto:stu@kommee.co.uk?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  }

  return (
    <MarketingShell>
      <main className="km-container km-secondary-main">
        <p className="km-eyebrow">LET'S TALK HOSPITALITY</p>
        <h1>Request a free demo<span className="km-dot">.</span></h1>
        <p className="km-secondary-lead">Tell us a little about your restaurant. We'll help you explore how Kommee could fit your kitchen.</p>
        <form onSubmit={prepareEmail} style={{ display: "grid", gap: 18, maxWidth: 600, padding: "24px", background: "#F7F5ED", color: "#203D30", borderRadius: 16 }}>
          <label style={{display:"grid",gap:6}}>Your name <input name="name" autoComplete="name" required maxLength={100} style={field} /></label>
          <label style={{display:"grid",gap:6}}>Restaurant or business name <input name="restaurant" autoComplete="organization" required maxLength={150} style={field} /></label>
          <label style={{display:"grid",gap:6}}>Email address <input name="email" type="email" autoComplete="email" required maxLength={254} style={field} /></label>
          <label style={{display:"grid",gap:6}}>Telephone (optional) <input name="phone" type="tel" autoComplete="tel" maxLength={40} style={field} /></label>
          <label style={{display:"grid",gap:6}}>How can we help? (optional) <textarea name="message" rows={4} maxLength={1000} style={field} /></label>
          <p style={{margin:0}}>We'll use your details to respond to your enquiry. Please don't include confidential information. Read our <Link href="/privacy-policy" style={{textDecoration:"underline"}}>privacy policy</Link>.</p>
          <p id="email-handoff" style={{margin:0}}>This opens a draft in your email app. Your enquiry is only sent when you press Send in that app.</p>
          <button type="submit" className="km-btn km-btn-accent" aria-describedby="email-handoff">Prepare demo enquiry</button>
          <p style={{margin:0}}>Prefer to email us directly? <a href="mailto:stu@kommee.co.uk" style={{textDecoration:"underline",overflowWrap:"anywhere"}}>stu@kommee.co.uk</a>.</p>
        </form>
        <div className="km-secondary-actions"><Link className="km-btn km-btn-outline" href="/demo">Explore the sample demo</Link></div>
      </main>
    </MarketingShell>
  );
}
