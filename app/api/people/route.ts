import { createClient } from "@supabase/supabase-js";
import { requireOrganisation } from "../../lib/serverAuth";
import { requireKommeeSupabaseUrl } from "../../lib/kommeeSupabase";

export async function GET(request: Request) {
  try {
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
    if (staff?.is_staff !== true) return Response.json({ error: "Staff access required." }, { status: 403 });
    const canManage = role === "owner" || role === "admin";
    if (!canManage) {
      const { data: assignment, error: assignmentError } = await client.from("site_memberships")
        .select("is_staff").eq("site_id", siteId).eq("user_id", user.id).maybeSingle();
      if (assignmentError) throw assignmentError;
      if (assignment?.is_staff !== true) return Response.json({ error: "Site staff access required." }, { status: 403 });
    }
    const from = new Date();
    const until = new Date(from.getTime() + 7 * 86400000);
    const query = client.from("rota_shifts")
      .select("id,user_id,starts_at,ends_at,role_label,status")
      .eq("organisation_id", organisationId).eq("site_id", siteId)
      .gt("ends_at", from.toISOString()).lt("starts_at", until.toISOString())
      .order("starts_at");
    if (!canManage) query.eq("status", "published");
    const { data: shifts, error } = await query.limit(501);
    if (error || !shifts || shifts.length > 500) throw new Error("Rota unavailable");

    // Also enforce visibility on the returned rows before looking up names.
    const visible = shifts.filter(shift => shift.status === "published" || (canManage && shift.status === "draft"));
    const ids = [...new Set(visible.map(shift => shift.user_id))];
    const names = new Map<string, string>();
    if (ids.length) {
      const { data, error: profileError } = await client.from("profiles").select("id,full_name").in("id", ids);
      if (profileError) throw profileError;
      for (const profile of data ?? []) names.set(profile.id, profile.full_name);
    }
    return Response.json({
      siteId, organisationId, siteName, canManage,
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
