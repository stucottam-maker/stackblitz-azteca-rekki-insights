"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useWorkspace } from "../components/WorkspaceProvider";
import { supabase } from "../lib/supabase";

type Rota = {
  organisationId: string;
  siteId: string;
  siteName: string;
  canManage: boolean;
  shifts: Array<{
    id: string;
    name: string;
    role_label: string;
    starts_at: string;
    ends_at: string;
    status: "draft" | "published";
  }>;
};

const dateTime = new Intl.DateTimeFormat("en-GB", {
  weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
});

export default function PeoplePage() {
  const { activeWorkspace, switching } = useWorkspace();
  const [rota, setRota] = useState<Rota | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const org = activeWorkspace?.organisationId;
  const site = activeWorkspace?.siteId;

  useEffect(() => {
    if (!site || !org || switching) return;
    const controller = new AbortController();
    async function load() {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error("Please sign in again.");
      const response = await fetch("/api/people", {
        headers: { Authorization: `Bearer ${session.access_token}` },
        signal: controller.signal, cache: "no-store",
      });
      if (response.status === 402) throw new Error("This restaurant needs an active subscription.");
      if (!response.ok) throw new Error("Could not load the rota for this site.");
      const result: Rota = await response.json();
      if (result.siteId !== site || result.organisationId !== org) throw new Error("Please select your restaurant again.");
      if (!controller.signal.aborted) {
        setError("");
        setRota(result);
      }
    }
    load().catch(reason => {
      if (!controller.signal.aborted) setError(reason.message || "Could not load the rota.");
    });
    return () => controller.abort();
  }, [org, site, switching, attempt]);

  if (!site || switching) return <p role="status">Select a restaurant to view your rota.</p>;
  if (error) return <section className="panel" role="alert">
    <p>{error}</p>
    <button type="button" className="primary-button" onClick={() => {
      setError("");
      setAttempt(value => value + 1);
    }}>Try again</button>
  </section>;
  if (!rota || rota.siteId !== site || rota.organisationId !== org) return <p role="status">Loading rota…</p>;

  return <div className="page">
    <header className="page-header">
      <div>
        <p className="panel-kicker">{rota.siteName}</p>
        <h1>People &amp; Rotas</h1>
        <p>Next seven days · {dateTime.resolvedOptions().timeZone}</p>
      </div>
      {rota.canManage && <Link className="secondary-inline-button" href="/settings#team">Manage team</Link>}
    </header>
    <section className="panel" aria-label="Shifts">
      {!rota.shifts.length && <p>No shifts to show for this site in the next seven days.</p>}
      {rota.shifts.map(shift => (
        <article key={shift.id} style={{paddingBlock:16, borderBottom:"1px solid #dfe8e2", overflowWrap:"anywhere"}}>
          <strong>{shift.name} · {shift.role_label}</strong>
          {shift.status === "draft" && <span> · Draft</span>}
          <p>
            <time dateTime={shift.starts_at}>{dateTime.format(new Date(shift.starts_at))}</time>
            {" – "}
            <time dateTime={shift.ends_at}>{dateTime.format(new Date(shift.ends_at))}</time>
          </p>
        </article>
      ))}
    </section>
  </div>;
}
