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
  canEdit: boolean;
  shifts: Array<{
    id: string;
    name: string;
    updated_at: string;
    role_label: string;
    starts_at: string;
    ends_at: string;
    status: "draft" | "published";
  }>;
};

const dateTime = new Intl.DateTimeFormat("en-GB", {
  weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
});

function localMinute(iso: string) {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function DraftShift({ shift, rota, refresh }: {
  shift: Rota["shifts"][number];
  rota: Rota;
  refresh: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState(false);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const fields = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const publish = submitter instanceof HTMLButtonElement && submitter.value === "publish";
    setSaving(true);
    setMessage("");
    try {
      const time = (key: string, previous: string) => {
        const value = String(fields.get(key));
        if (value === localMinute(previous)) return previous;
        const date = new Date(value);
        if (!Number.isFinite(date.getTime()) || localMinute(date.toISOString()) !== value) {
          throw Error("Choose a valid local time.");
        }
        return date.toISOString();
      };
      const start = time("start", shift.starts_at);
      const end = time("end", shift.ends_at);
      if (Date.parse(end) <= Date.parse(start)) throw Error("End must be after start.");
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw Error("Please sign in again.");
      const response = await fetch("/api/people", {
        method: "PATCH",
        headers: { Authorization: 'Bearer ' + session.access_token, "Content-Type": "application/json" },
        body: JSON.stringify({
          siteId: rota.siteId, organisationId: rota.organisationId, id: shift.id,
          updated_at: shift.updated_at, starts_at: start, ends_at: end,
          role_label: fields.get("role"), status: publish ? "published" : "draft",
        }),
      });
      if (response.status === 409) throw Error("The shift has changed. Reload the rota to continue.");
      if (response.status !== 204) throw Error("Could not save. Check your access and shift times.");
      setEditing(false);
      refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save this shift.");
    } finally {
      setSaving(false);
    }
  }

  if (!editing) return <button type="button" className="secondary-inline-button"
    onClick={() => setEditing(true)}>Edit draft</button>;

  return <form onSubmit={save} aria-label={`Edit shift for ${shift.name}`}>
    <fieldset disabled={saving} style={{display:"grid", gap:12, minWidth:0, border:0, padding:0}}>
      <label>Role <input required maxLength={80} name="role" defaultValue={shift.role_label} /></label>
      <label>Start <input required type="datetime-local" name="start" defaultValue={localMinute(shift.starts_at)} /></label>
      <label>End <input required type="datetime-local" name="end" defaultValue={localMinute(shift.ends_at)} /></label>
      <div style={{display:"flex", gap:8, flexWrap:"wrap"}}>
        <button type="submit" className="secondary-inline-button" value="draft">Save draft</button>
        <button type="submit" className="primary-button" value="publish">Publish shift</button>
        <button type="button" onClick={() => { setEditing(false); setMessage(""); }}>Cancel</button>
      </div>
    </fieldset>
    {message && <p role="alert">{message} <button type="button" onClick={refresh}>Reload rota</button></p>}
  </form>;
}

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
          {rota.canEdit && shift.status === "draft" && (
            <DraftShift key={shift.updated_at} shift={shift} rota={rota}
              refresh={() => { setRota(null); setAttempt(value => value + 1); }} />
          )}
        </article>
      ))}
    </section>
  </div>;
}
