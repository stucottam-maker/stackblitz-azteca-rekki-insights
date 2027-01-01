import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireOrganisation, serviceSupabase } from "../../lib/serverAuth";
import { requireKommeeSupabaseUrl } from "../../lib/kommeeSupabase";
import { peoplePermissions, validDay, validTime, validUuid, validAttendanceCoordinates } from "../../lib/peopleAccess";

export const dynamic = "force-dynamic";
const fail = (status: number, message: string): never => { throw Object.assign(new Error(message), { status }); };
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
function failure(error: unknown) {
  const value = error as { status?: number; message?: string };
  const status = value.status && [400, 401, 402, 403, 409, 503].includes(value.status) ? value.status : 500;
  return reply({ error: status === 500 ? "People & Rotas is temporarily unavailable." : value.message }, status);
}
function checked<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw result.error;
  return result.data;
}

async function access(request: Request, organisationId: unknown, siteId: unknown) {
  if (!validUuid(organisationId) || !validUuid(siteId)) fail(400, "Choose your restaurant again.");
  const context = await requireOrganisation(request);
  if (context.organisationId !== organisationId || context.siteId !== siteId) fail(403, "Restaurant selection changed. Reload and try again.");
  const scope = { organisation_id: context.organisationId, site_id: context.siteId };
  const [org, site] = await Promise.all([
    serviceSupabase.from("organisation_members").select("user_id,role,is_staff").eq("organisation_id", scope.organisation_id),
    serviceSupabase.from("site_memberships").select("user_id,role,is_staff").eq("site_id", scope.site_id),
  ]);
  const orgMembers = checked(org) ?? [];
  const siteMembers = checked(site) ?? [];
  const membership = orgMembers.find(member => member.user_id === context.user.id);
  if (!membership || membership.role !== context.role ||
    (!["owner", "admin"].includes(context.role) && !siteMembers.some(member => member.user_id === context.user.id))) {
    fail(403, "Restaurant membership changed. Reload and try again.");
  }
  const permissions = peoplePermissions(context.user.id, context.role, orgMembers, siteMembers);
  if (!permissions.canManage && !permissions.canWork) fail(403, "You are not assigned to this site's staff team.");
  return { ...context, ...permissions, scope };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const context = await access(request, searchParams.get("organisationId"), searchParams.get("siteId"));
    const from = searchParams.get("from"), to = searchParams.get("to");
    const start = new Date(from ?? ""), end = new Date(to ?? "");
    if (!from || !to || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) ||
      end.getTime() - start.getTime() < 6 * 86400000 || end.getTime() - start.getTime() > 8 * 86400000) fail(400, "Choose a valid rota week.");
    const firstDay = searchParams.get("firstDay"), lastDay = searchParams.get("lastDay");
    if (!validDay(firstDay) || !validDay(lastDay) ||
      Date.parse(lastDay! + "T00:00:00Z") - Date.parse(firstDay! + "T00:00:00Z") !== 7 * 86400000) fail(400, "Choose a valid rota week.");
    const { scope, canManage, canWork, team, user } = context;
    const ids = team.map(member => member.user_id);
    if (!ids.length) return reply({ team: [], shifts: [], availability: [], timeOff: [], entries: [], canManage, canWork, attendanceReady: false, userId: user.id });
    // Until the reviewed migration and verified site configuration exist,
    // the clock is disabled without breaking the rest of the People route.
    const config = canWork ? await serviceSupabase.from("site_attendance_settings").select("enabled").eq("site_id", scope.site_id).eq("enabled", true).limit(1) : null;
    const attendanceReady = Boolean(config && !config.error && config.data?.[0]?.enabled === true);
    let shifts = serviceSupabase.from("rota_shifts").select("id,user_id,starts_at,ends_at,role_label,status").match(scope)
      .in("user_id", ids).gte("starts_at", start.toISOString()).lt("starts_at", end.toISOString()).order("starts_at");
    if (!canManage) shifts = shifts.eq("status", "published");
    let availability = serviceSupabase.from("staff_availability").select("id,user_id,availability_date,available_from,available_until,is_unavailable,notes")
      .match(scope).in("user_id", ids).gte("availability_date", firstDay!).lt("availability_date", lastDay!);
    let leave = serviceSupabase.from("time_off_requests").select("id,user_id,starts_on,ends_on,reason,status").match(scope).in("user_id", ids).order("starts_on");
    if (!canManage) { availability = availability.eq("user_id", user.id); leave = leave.eq("user_id", user.id); }
    const [profiles, rota, available, timeOff, entries] = await Promise.all([
      serviceSupabase.from("profiles").select("id,full_name").in("id", ids),
      shifts, availability, leave,
      canWork ? serviceSupabase.from("time_entries").select("id,user_id,clocked_in_at,clocked_out_at").match(scope)
        .eq("user_id", user.id).order("clocked_in_at", { ascending: false }).limit(100) : Promise.resolve({ data: [], error: null }),
    ]);
    const names = new Map((checked(profiles) ?? []).map(profile => [profile.id, profile.full_name]));
    return reply({ team: team.map(member => ({ user_id: member.user_id, role: member.role, profiles: { full_name: names.get(member.user_id) ?? null } })),
      shifts: checked(rota), availability: checked(available), timeOff: checked(timeOff), entries: checked(entries), canManage, canWork, attendanceReady, userId: user.id });
  } catch (error) { return failure(error); }
}

function note(value: unknown, max: number): string | null {
  if (typeof value !== "string" || value.length > max) fail(400, "Check the text fields.");
  return (value as string).trim() || null;
}

export async function POST(request: Request) {
  try {
    let body: Record<string, unknown>;
    try { body = await request.json(); } catch { return reply({ error: "Invalid request." }, 400); }
    if (!body || typeof body !== "object" || Array.isArray(body)) fail(400, "Invalid request.");
    const context = await access(request, body.organisationId, body.siteId);
    const { scope, canManage, canWork, user, team, token } = context;
    if (body.action === "clockAttendance") {
      if (!canWork) fail(403, "Only assigned staff can clock in or out.");
      const direction = body.direction;
      const expected = body.entryId ?? null;
      if ((direction !== "in" && direction !== "out") ||
        (direction === "in" && expected !== null) ||
        (direction === "out" && !validUuid(expected))) fail(400, "Invalid attendance action.");
      if (!validAttendanceCoordinates(body.latitude, body.longitude, body.accuracy)) fail(400, "A reliable location fix is required. Try again with precise location enabled.");
      const result = await serviceSupabase.rpc("kommee_clock_attendance", {
        p_organisation_id: scope.organisation_id, p_site_id: scope.site_id, p_user_id: user.id,
        p_action: direction, p_expected_entry_id: expected, p_latitude: body.latitude, p_longitude: body.longitude, p_accuracy: body.accuracy,
      });
      if (result.error) {
        const errors: Record<string, [number, string]> = {
          attendance_not_allowed: [403, "You are not assigned as staff at this site."],
          attendance_subscription_required: [402, "An active subscription is required."],
          attendance_not_configured: [503, "Secure attendance has not been configured for this restaurant."],
          attendance_location_invalid: [400, "Location accuracy is insufficient. Please try again."],
          attendance_invalid_action: [400, "Invalid attendance action."],
          attendance_outside_zone: [403, "You must be within the restaurant’s approved clock-in area."],
          attendance_already_open: [409, "You already have an open shift. Refresh your attendance before trying again."],
          attendance_stale_entry: [409, "That attendance entry is no longer open. Refresh and try again."],
          attendance_invalid_sequence: [409, "This entry needs to be reviewed by a manager."],
        };
        const known = errors[result.error.message];
        if (known) fail(known[0], known[1]);
        fail(503, "Secure attendance is temporarily unavailable. No successful clock has been confirmed.");
      }
      if (!validUuid(result.data)) fail(503, "Attendance was not confirmed. Refresh before trying again.");
      return reply({ ok: true, entryId: result.data });
    }
    // Use the verified employee's token for writes so existing database RLS remains
    // a second check on access. Service access is only used for explicitly scoped reads.
    const client = createClient(requireKommeeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL),
      (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
      { global: { headers: { Authorization: "Bearer " + token } }, auth: { autoRefreshToken: false, persistSession: false } });
    const staffIds = team.map(member => member.user_id);
    const own = { ...scope, user_id: user.id };
    const manager = () => { if (!canManage) fail(403, "Only managers can change the rota or review requests."); };
    const staff = () => { if (!canWork) fail(403, "Only assigned staff can submit availability or leave."); };
    switch (body.action) {
      case "createShift": {
        manager();
        if (!validUuid(body.userId) || !staffIds.includes(body.userId as string)) fail(400, "Choose an active staff member at this site.");
        const start = new Date(typeof body.startsAt === "string" ? body.startsAt : "");
        const end = new Date(typeof body.endsAt === "string" ? body.endsAt : "");
        if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) ||
          end <= start || end.getTime() - start.getTime() > 24 * 3600000) fail(400, "Shift end must be after its start (maximum 24 hours).");
        const role = note(body.roleLabel, 80);
        if (!role) fail(400, "Enter a shift role.");
        checked(await client.from("rota_shifts").insert({ ...scope, user_id: body.userId, starts_at: start.toISOString(),
          ends_at: end.toISOString(), role_label: role, notes: note(body.notes, 500), status: "draft", created_by: user.id }).select("id").single());
        break;
      }
      case "publishRota": {
        manager();
        const ids = body.ids;
        if (!Array.isArray(ids) || !ids.length || ids.length > 500 || !ids.every(validUuid)) fail(400, "Choose valid draft shifts.");
        const unique = [...new Set(ids as string[])];
        if (!staffIds.length) fail(409, "No eligible staff are assigned.");
        const drafts = checked(await client.from("rota_shifts").select("id").match(scope).in("id", unique).in("user_id", staffIds).eq("status", "draft")) ?? [];
        if (drafts.length !== unique.length) fail(409, "The rota changed. Reload and try again.");
        const changed = checked(await client.from("rota_shifts").update({ status: "published", updated_at: new Date().toISOString() })
          .match(scope).in("id", unique).in("user_id", staffIds).eq("status", "draft").select("id")) ?? [];
        if (changed.length !== unique.length) fail(409, "Some shifts changed. Reload and review the rota.");
        break;
      }
      case "saveAvailability": {
        staff();
        if (!validDay(body.date) || typeof body.unavailable !== "boolean") fail(400, "Choose a valid availability date.");
        const unavailable = body.unavailable === true;
        if (!unavailable && (!validTime(body.from) || !validTime(body.until) || String(body.from) >= String(body.until))) fail(400, "Choose a valid availability interval.");
        checked(await client.from("staff_availability").upsert({ ...own, availability_date: body.date,
          available_from: unavailable ? null : body.from, available_until: unavailable ? null : body.until,
          is_unavailable: unavailable, notes: note(body.notes, 300), updated_at: new Date().toISOString()
        }, { onConflict: "site_id,user_id,availability_date" }).select("id").single());
        break;
      }
      case "requestLeave": {
        staff();
        if (!validDay(body.startsOn) || !validDay(body.endsOn) || String(body.startsOn) > String(body.endsOn)) fail(400, "Choose valid time-off dates.");
        checked(await client.from("time_off_requests").insert({ ...own, starts_on: body.startsOn, ends_on: body.endsOn,
          reason: note(body.reason, 500), status: "pending" }).select("id").single());
        break;
      }
      case "reviewLeave": {
        manager();
        if (!validUuid(body.id) || !["approved", "declined"].includes(String(body.status))) fail(400, "Choose a valid request and decision.");
        if (!staffIds.length) fail(409, "No eligible staff are assigned.");
        const changed = checked(await client.from("time_off_requests").update({ status: body.status, reviewed_by: user.id,
          reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString() }).match(scope).eq("id", body.id)
          .in("user_id", staffIds).eq("status", "pending").select("id")) ?? [];
        if (changed.length !== 1) fail(409, "That request is no longer pending at this site.");
        break;
      }
      default: fail(400, "Unsupported People action.");
    }
    return reply({ ok: true });
  } catch (error) { return failure(error); }
}
