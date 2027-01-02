import { createClient } from "@supabase/supabase-js";
import { requireOrganisation } from "../../lib/serverAuth";
import { requireKommeeSupabaseUrl } from "../../lib/kommeeSupabase";

async function rotaAccess(request: Request) {
  const { token, siteId, organisationId, user, siteName, role } = await requireOrganisation(request);
  // Preserve shift RLS, including the draft visibility rules, on every query.
  const client = createClient(
    requireKommeeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL),
    (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)!,
    { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } }
  );
  const { data: staff, error: staffError } = await client.from("organisation_members")
    .select("is_staff").eq("organisation_id", organisationId).eq("user_id", user.id).maybeSingle();
  if (staffError) throw staffError;
  if (staff?.is_staff !== true) throw Object.assign(Error(), { status: 403 });
  const canManage = role === "owner" || role === "admin";
  let canEdit = canManage;
  if (!canManage) {
    const { data: assignment, error: assignmentError } = await client.from("site_memberships")
      .select("is_staff,role").eq("site_id", siteId).eq("user_id", user.id).maybeSingle();
    if (assignmentError) throw assignmentError;
    if (assignment?.is_staff !== true) throw Object.assign(Error(), { status: 403 });
    canEdit = role === "manager" || assignment.role === "manager";
  }
  return { client, siteId, organisationId, user, siteName, canManage, canEdit };
}

export async function GET(request: Request) {
  try {
    const { client, siteId, organisationId, user, siteName, canManage, canEdit } = await rotaAccess(request);
    const from = new Date();
    const until = new Date(from.getTime() + 7 * 86400000);
    const query = client.from("rota_shifts")
      .select("id,user_id,starts_at,ends_at,role_label,status,updated_at")
      .eq("organisation_id", organisationId).eq("site_id", siteId)
      .gt("ends_at", from.toISOString()).lt("starts_at", until.toISOString())
      .order("starts_at");
    if (!canEdit) query.eq("status", "published");
    const { data: shifts, error } = await query.limit(501);
    if (error || !shifts || shifts.length > 500) throw new Error("Rota unavailable");

    // Also enforce visibility on the returned rows before looking up names.
    const visible = shifts.filter(shift => shift.status === "published" || (canEdit && shift.status === "draft"));
    const ids = [...new Set(visible.map(shift => shift.user_id))];
    const names = new Map<string, string>();
    if (ids.length) {
      const { data, error: profileError } = await client.from("profiles").select("id,full_name").in("id", ids);
      if (profileError) throw profileError;
      for (const profile of data ?? []) names.set(profile.id, profile.full_name);
    }
    return Response.json({
      siteId, organisationId, siteName, canManage, canEdit,
      shifts: visible.map(({ user_id, ...shift }) => ({
        ...shift, name: user_id === user.id ? "You" : names.get(user_id) || "Team member",
      })),
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    return Response.json({ error: "Unable to load the rota." },
      { status: status && [401,402,403].includes(status) ? status : 503 });
  }
}

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

export async function PATCH(request: Request) {
  try {
    const { client, siteId, organisationId, canEdit } = await rotaAccess(request);
    if (!canEdit) return Response.json({ error: "Manager access required." }, { status: 403 });

    const body = await request.json().catch(() => null);
    const invalid = () => Response.json({ error: "Check the shift details." }, { status: 400 });
    if (!body || body.siteId !== siteId || body.organisationId !== organisationId) return invalid();
    const { id, updated_at, starts_at, ends_at, role_label, status } = body;
    if (typeof id !== "string" || !uuid.test(id) || typeof role_label !== "string"
        || !role_label.trim() || role_label.trim().length > 80
        || ![updated_at, starts_at, ends_at].every(value =>
          typeof value === "string" && timestamp.test(value) && Number.isFinite(Date.parse(value)))
        || Date.parse(ends_at) <= Date.parse(starts_at)
        || (status !== "draft" && status !== "published")) return invalid();

    // A single conditional write prevents a stale draft from replacing a published shift.
    const { data, error } = await client.from("rota_shifts")
      .update({ role_label: role_label.trim(), starts_at, ends_at, status, updated_at: new Date().toISOString() })
      .eq("organisation_id", organisationId).eq("site_id", siteId)
      .eq("id", id).eq("status", "draft").eq("updated_at", updated_at)
      .select("id").maybeSingle();
    if (error) throw error;
    if (!data) return Response.json({ error: "Reload the rota before editing this shift." }, { status: 409 });
    return new Response(null, { status: 204 });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    return Response.json({ error: "Unable to save the shift." },
      { status: status && [401,402,403].includes(status) ? status : 503 });
  }
}
