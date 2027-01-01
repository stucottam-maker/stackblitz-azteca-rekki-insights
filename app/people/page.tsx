"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { useWorkspace } from "../components/WorkspaceProvider";

type Tab = "rota" | "clock" | "availability";
type TeamMember = { user_id: string; role: string; profiles: { full_name: string | null } | { full_name: string | null }[] | null };
type Shift = { id: string; user_id: string; starts_at: string; ends_at: string; role_label: string; status: "draft" | "published" };
type Availability = { id: string; user_id: string; availability_date: string; available_from: string | null; available_until: string | null; is_unavailable: boolean; notes: string | null };
type TimeOff = { id: string; user_id: string; starts_on: string; ends_on: string; reason: string | null; status: "pending" | "approved" | "declined" };
type TimeEntry = { id: string; user_id: string; clocked_in_at: string; clocked_out_at: string | null };

const dayKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const addDays = (date: Date, days: number) => { const next = new Date(date); next.setDate(next.getDate() + days); return next; };
const mondayOf = (date: Date) => {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
  return copy;
};
const displayTime = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const relationName = (member: TeamMember) => {
  const profile = Array.isArray(member.profiles) ? member.profiles[0] : member.profiles;
  return profile?.full_name?.trim() || "Unnamed team member";
};
const initials = (name: string) => name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();

export default function PeoplePage() {
  const { activeWorkspace } = useWorkspace();
  if (!activeWorkspace) return <div className="people-page"><p className="people-loading">Select a restaurant to view People &amp; Rotas.</p></div>;
  return <PeopleWorkspace key={activeWorkspace.organisationId + "." + activeWorkspace.siteId} />;
}

function PeopleWorkspace() {
  const { activeWorkspace } = useWorkspace();
  const requestVersion = useRef(0);
  const [isManager, setIsManager] = useState(false);
  const [canWork, setCanWork] = useState(false);
  const [attendanceReady, setAttendanceReady] = useState(false);
  const [hasData, setHasData] = useState(false);
  const [tab, setTab] = useState<Tab>("rota");
  const [weekStart, setWeekStart] = useState(() => mondayOf(new Date()));
  const [userId, setUserId] = useState("");
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [availability, setAvailability] = useState<Availability[]>([]);
  const [timeOff, setTimeOff] = useState<TimeOff[]>([]);
  const [entries, setEntries] = useState<TimeEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [shiftOpen, setShiftOpen] = useState(false);
  const [shiftDraft, setShiftDraft] = useState({ user_id: "", date: dayKey(new Date()), start: "09:00", end: "17:00", role_label: "Team member", notes: "" });
  const [availabilityDraft, setAvailabilityDraft] = useState({ date: dayKey(new Date()), from: "09:00", until: "17:00", unavailable: false, notes: "" });
  const [leaveDraft, setLeaveDraft] = useState({ starts_on: dayKey(new Date()), ends_on: dayKey(new Date()), reason: "" });

  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)), [weekStart]);
  const names = useMemo(() => new Map(team.map((member) => [member.user_id, relationName(member)])), [team]);
  const currentEntry = entries.find((entry) => entry.user_id === userId && !entry.clocked_out_at);

  const callPeople = useCallback(async (query: URLSearchParams | null, action?: Record<string, unknown>) => {
    if (!activeWorkspace) throw new Error("Select a restaurant.");
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error || !session) throw new Error("Please sign in again.");
    const scope = { organisationId: activeWorkspace.organisationId, siteId: activeWorkspace.siteId };
    const parameters = new URLSearchParams({ ...scope, ...(query ? Object.fromEntries(query) : {}) });
    const response = await fetch("/api/people" + (action ? "" : "?" + parameters.toString()), {
      method: action ? "POST" : "GET",
      headers: { Authorization: "Bearer " + session.access_token, ...(action ? { "Content-Type": "application/json" } : {}) },
      ...(action ? { body: JSON.stringify({ ...action, ...scope }) } : {}),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "People & Rotas is temporarily unavailable.");
    return result;
  }, [activeWorkspace]);

  const loadData = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setHasData(false);
    try {
      const weekEnd = addDays(weekStart, 7);
      const data = await callPeople(new URLSearchParams({ from: weekStart.toISOString(), to: weekEnd.toISOString(), firstDay: dayKey(weekStart), lastDay: dayKey(weekEnd) }));
      if (version !== requestVersion.current) return;
      setTeam(data.team as TeamMember[]);
      setShifts(data.shifts as Shift[]);
      setAvailability(data.availability as Availability[]);
      setTimeOff(data.timeOff as TimeOff[]);
      setEntries(data.entries as TimeEntry[]);
      setUserId(data.userId);
      setIsManager(data.canManage === true);
      setCanWork(data.canWork === true);
      setAttendanceReady(data.attendanceReady === true);
      setShiftDraft(draft => ({ ...draft, user_id: data.team.some((member: TeamMember) => member.user_id === draft.user_id) ? draft.user_id : data.team[0]?.user_id ?? "" }));
      setHasData(true);
    } catch (error) {
      if (version !== requestVersion.current) return;
      setTeam([]); setShifts([]); setAvailability([]); setTimeOff([]); setEntries([]);
      setIsManager(false); setCanWork(false); setAttendanceReady(false);
      setMessage(error instanceof Error ? error.message : "Could not load your team.");
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [callPeople, weekStart]);

  const invalidateLoad = useCallback(() => { requestVersion.current++; }, []);
  useEffect(() => {
    // Defer the initial load; invalidate pending requests when the week changes or
    // the workspace component is removed. No stale data is shown after failed loads.
    const timer = window.setTimeout(() => { setMessage(""); void loadData(); }, 0);
    return () => { window.clearTimeout(timer); invalidateLoad(); };
  }, [loadData, invalidateLoad]);

  async function mutate(action: Record<string, unknown>, success: string) {
    if (busy || loading || !hasData) return;
    setBusy(true); setMessage("");
    try {
      await callPeople(null, action);
      setMessage(success);
      setShiftOpen(false);
      await loadData();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not save changes."); }
    finally { setBusy(false); }
  }

  async function createShift(event: FormEvent) {
    event.preventDefault();
    if (!isManager) return;
    const starts = new Date(`${shiftDraft.date}T${shiftDraft.start}:00`);
    let ends = new Date(`${shiftDraft.date}T${shiftDraft.end}:00`);
    // Overnight hospitality shifts may finish on the following day.
    if (ends < starts) ends = addDays(ends, 1);
    if (!Number.isFinite(starts.getTime()) || !Number.isFinite(ends.getTime()) || ends <= starts) { setMessage("Choose a valid shift interval."); return; }
    await mutate({ action: "createShift", userId: shiftDraft.user_id, startsAt: starts.toISOString(), endsAt: ends.toISOString(),
      roleLabel: shiftDraft.role_label, notes: shiftDraft.notes }, "Draft shift added.");
  }

  async function publishRota() {
    if (!isManager) return;
    const ids = shifts.filter(shift => shift.status === "draft").map(shift => shift.id);
    if (!ids.length) { setMessage("This week has no draft shifts."); return; }
    await mutate({ action: "publishRota", ids }, "Rota published to the team.");
  }

  async function toggleClock() {
    if (busy || loading || !hasData || !canWork || !attendanceReady) return;
    if (!navigator.geolocation) { setMessage("Location is not available on this device."); return; }
    setBusy(true); setMessage("");
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
      });
      // Geolocation coordinates are sent only on an explicit clock action.
      // Database and API enforce the site and accuracy boundary again.
      await callPeople(null, { action: "clockAttendance", direction: currentEntry ? "out" : "in",
        entryId: currentEntry?.id ?? null, latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy });
      setMessage(currentEntry ? "You’re clocked out." : "You’re clocked in.");
      await loadData();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to verify your location. Check precise location permission and try again.");
    } finally { setBusy(false); }
  }

  async function saveAvailability(event: FormEvent) {
    event.preventDefault();
    if (!canWork) return;
    await mutate({ action: "saveAvailability", ...availabilityDraft }, "Availability saved.");
  }

  async function requestLeave(event: FormEvent) {
    event.preventDefault();
    if (!canWork) return;
    await mutate({ action: "requestLeave", startsOn: leaveDraft.starts_on, endsOn: leaveDraft.ends_on, reason: leaveDraft.reason }, "Time-off request sent.");
  }

  async function reviewLeave(id: string, status: "approved" | "declined") {
    if (!isManager) return;
    await mutate({ action: "reviewLeave", id, status }, `Request ${status}.`);
  }

  const totalHours = shifts.reduce((total, shift) => total + (new Date(shift.ends_at).getTime() - new Date(shift.starts_at).getTime()) / 3_600_000, 0);

  return <div className="people-page">
    <header className="people-header">
      <div><p className="people-kicker">{activeWorkspace?.siteName || "Your restaurant"}</p><h1>People &amp; rotas</h1><p>Plan the week, support your team and keep hours accurate.</p></div>
      {isManager && hasData && !loading && tab === "rota" && <div className="people-header-actions"><button className="people-button secondary" disabled={busy || !team.length} onClick={() => setShiftOpen(true)}>+ Add shift</button><button className="people-button" disabled={busy} onClick={() => void publishRota()}>Publish rota</button></div>}
    </header>
    <nav className="people-tabs" aria-label="People tools">{([ ["rota", "Rota"], ["clock", "Clock in/out"], ["availability", "Availability & leave"] ] as const).map(([value, label]) => <button key={value} className={tab === value ? "active" : ""} onClick={() => setTab(value)}>{label}</button>)}</nav>
    {message && <p className="people-message" role="status">{message}</p>}
    {loading ? <div className="people-loading">Loading your team…</div> : !hasData ? <div className="people-empty"><button className="people-button" onClick={() => { setMessage(""); void loadData(); }}>Retry</button></div> : <>
      {tab === "rota" && <>
        <section className="rota-toolbar"><button aria-label="Previous week" disabled={busy} onClick={() => { setHasData(false); setShiftOpen(false); setWeekStart(addDays(weekStart, -7)); }}>‹</button><div><strong>{weekStart.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – {days[6].toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</strong><span>{shifts.some((shift) => shift.status === "draft") ? "Draft changes" : "Published"}</span></div><button aria-label="Next week" disabled={busy} onClick={() => { setHasData(false); setShiftOpen(false); setWeekStart(addDays(weekStart, 7)); }}>›</button><div className="rota-summary"><span>{shifts.length} shifts</span><span>{totalHours.toFixed(1)} scheduled hours</span></div></section>
        <section className="rota-board" aria-label="Weekly rota">
          <div className="rota-grid rota-head"><div className="rota-person-head">Team member</div>{days.map((day) => <div key={dayKey(day)}><strong>{day.toLocaleDateString("en-GB", { weekday: "short" })}</strong><span>{day.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span></div>)}</div>
          {team.length ? team.map((member) => { const name = relationName(member); return <div className="rota-grid rota-row" key={member.user_id}><div className="rota-person"><span className="person-avatar">{initials(name)}</span><span><strong>{name}</strong><small>{member.role}</small></span></div>{days.map((day) => { const date = dayKey(day); const dayShifts = shifts.filter((shift) => shift.user_id === member.user_id && dayKey(new Date(shift.starts_at)) === date); const away = timeOff.find((item) => item.user_id === member.user_id && item.status === "approved" && item.starts_on <= date && item.ends_on >= date); const unavailable = availability.find((item) => item.user_id === member.user_id && item.availability_date === date && item.is_unavailable); return <div className="rota-cell" key={date}>{away ? <span className="rota-away">Time off</span> : unavailable ? <span className="rota-unavailable">Unavailable</span> : dayShifts.map((shift) => <article className={`shift-card ${shift.status}`} key={shift.id}><strong>{displayTime(shift.starts_at)}–{displayTime(shift.ends_at)}</strong><span>{shift.role_label}</span>{shift.status === "draft" && <small>Draft</small>}</article>)}</div>})}</div> }) : <div className="people-empty">No team members are assigned to this site yet.</div>}
        </section>
      </>}
      {tab === "clock" && <section className="clock-layout">
        <article className={`clock-card ${currentEntry ? "working" : ""}`}><div className="clock-icon">◷</div><p>{currentEntry ? "Shift in progress" : "Ready for your shift?"}</p><h2>{new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</h2><span>{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</span>{currentEntry && <div className="clock-since">Clocked in at {displayTime(currentEntry.clocked_in_at)}</div>}<button disabled={busy || !canWork || !attendanceReady} onClick={() => void toggleClock()}>{currentEntry ? "Clock out" : "Clock in"}</button><small>{!canWork ? "This account is not assigned as staff at this site." : attendanceReady ? "Clock in or out at the restaurant. Precise location is checked only when you use the button." : "Secure attendance is temporarily unavailable. Existing clock records are preserved."}</small></article>
        <article className="people-panel"><h2>Recent time</h2><p>Your latest clock records</p><div className="time-list">{entries.filter((entry) => entry.user_id === userId).slice(0, 8).map((entry) => <div key={entry.id}><span>{new Date(entry.clocked_in_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</span><strong>{displayTime(entry.clocked_in_at)} – {entry.clocked_out_at ? displayTime(entry.clocked_out_at) : "Now"}</strong></div>)}</div></article>
      </section>}
      {tab === "availability" && <section className="availability-layout">
        {canWork ? <div className="people-stack"><form className="people-panel people-form" onSubmit={saveAvailability}><h2>My availability</h2><p>Tell the rota planner when you can work.</p><label>Date<input type="date" required value={availabilityDraft.date} onChange={(event) => setAvailabilityDraft({ ...availabilityDraft, date: event.target.value })}/></label><label className="check-label"><input type="checkbox" checked={availabilityDraft.unavailable} onChange={(event) => setAvailabilityDraft({ ...availabilityDraft, unavailable: event.target.checked })}/> I’m unavailable all day</label>{!availabilityDraft.unavailable && <div className="form-pair"><label>From<input type="time" required value={availabilityDraft.from} onChange={(event) => setAvailabilityDraft({ ...availabilityDraft, from: event.target.value })}/></label><label>Until<input type="time" required value={availabilityDraft.until} onChange={(event) => setAvailabilityDraft({ ...availabilityDraft, until: event.target.value })}/></label></div>}<label>Note (optional)<input value={availabilityDraft.notes} maxLength={300} onChange={(event) => setAvailabilityDraft({ ...availabilityDraft, notes: event.target.value })} placeholder="College until 2pm…"/></label><button disabled={busy}>Save availability</button></form>
        <form className="people-panel people-form" onSubmit={requestLeave}><h2>Request time off</h2><p>Your manager can approve this here.</p><div className="form-pair"><label>First day<input type="date" required value={leaveDraft.starts_on} onChange={(event) => setLeaveDraft({ ...leaveDraft, starts_on: event.target.value })}/></label><label>Last day<input type="date" required min={leaveDraft.starts_on} value={leaveDraft.ends_on} onChange={(event) => setLeaveDraft({ ...leaveDraft, ends_on: event.target.value })}/></label></div><label>Reason (optional)<input maxLength={500} value={leaveDraft.reason} onChange={(event) => setLeaveDraft({ ...leaveDraft, reason: event.target.value })} placeholder="Holiday"/></label><button disabled={busy}>Send request</button></form></div> : <div className="people-panel"><h2>Staff access</h2><p>This account can manage the team but is not assigned as staff at this site.</p></div>}
        <article className="people-panel"><h2>{isManager ? "Time-off requests" : "My requests"}</h2><p>{isManager ? "Review pending requests from your team." : "Track your leave requests."}</p><div className="request-list">{timeOff.length ? timeOff.map((request) => <div key={request.id}><span className="person-avatar small">{initials(names.get(request.user_id) || "TM")}</span><span><strong>{names.get(request.user_id) || "Team member"}</strong><small>{new Date(`${request.starts_on}T12:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })} – {new Date(`${request.ends_on}T12:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}{request.reason ? ` · ${request.reason}` : ""}</small></span><em className={request.status}>{request.status}</em>{isManager && request.status === "pending" && <span className="review-actions"><button disabled={busy} onClick={() => void reviewLeave(request.id, "approved")}>Approve</button><button disabled={busy} onClick={() => void reviewLeave(request.id, "declined")}>Decline</button></span>}</div>) : <div className="people-empty">No requests yet.</div>}</div></article>
      </section>}
    </>}
    {shiftOpen && hasData && isManager && <div className="people-modal" role="dialog" aria-modal="true" aria-labelledby="shift-title"><form className="people-panel people-form" onSubmit={createShift}><div className="modal-heading"><h2 id="shift-title">Add a shift</h2><button type="button" disabled={busy} aria-label="Close" onClick={() => setShiftOpen(false)}>×</button></div><label>Team member<select required value={shiftDraft.user_id} onChange={(event) => setShiftDraft({ ...shiftDraft, user_id: event.target.value })}>{team.map((member) => <option key={member.user_id} value={member.user_id}>{relationName(member)}</option>)}</select></label><label>Date<input type="date" required value={shiftDraft.date} onChange={(event) => setShiftDraft({ ...shiftDraft, date: event.target.value })}/></label><div className="form-pair"><label>Starts<input type="time" required value={shiftDraft.start} onChange={(event) => setShiftDraft({ ...shiftDraft, start: event.target.value })}/></label><label>Ends<input type="time" required value={shiftDraft.end} onChange={(event) => setShiftDraft({ ...shiftDraft, end: event.target.value })}/></label></div><label>Role<input required maxLength={80} value={shiftDraft.role_label} onChange={(event) => setShiftDraft({ ...shiftDraft, role_label: event.target.value })}/></label><label>Note (optional)<input maxLength={500} value={shiftDraft.notes} onChange={(event) => setShiftDraft({ ...shiftDraft, notes: event.target.value })}/></label><button disabled={busy}>Add draft shift</button></form></div>}
  </div>;
}
