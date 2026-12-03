import { createClient } from "@supabase/supabase-js";
import { requireKommeeSupabaseUrl } from "./kommeeSupabase";

function buildServiceSupabase() {
  const supabaseUrl = requireKommeeSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!serviceRoleKey) {
    throw Object.assign(
      new Error("Supabase server environment is not configured for this deployment."),
      { status: 503 }
    );
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

type ServiceSupabase = ReturnType<typeof buildServiceSupabase>;

let cachedServiceSupabase: ServiceSupabase | null = null;

function getServiceSupabase(): ServiceSupabase {
  if (!cachedServiceSupabase) cachedServiceSupabase = buildServiceSupabase();
  return cachedServiceSupabase;
}

// Keep the existing serviceSupabase API while avoiding construction at module-load
// time. This lets Next.js collect route metadata during preview builds even when
// server-only secrets are intentionally unavailable in that environment.
export const serviceSupabase = new Proxy({} as ServiceSupabase, {
  get(_target, property) {
    const client = getServiceSupabase();
    const value = Reflect.get(client as object, property);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

const ACTIVE_WORKSPACE_COOKIE = "kommee_workspace";

type Relation<T> = T | T[] | null;

function first<T>(value: Relation<T>): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

function requestedWorkspace(request: Request) {
  const cookieHeader = request.headers.get("cookie") || "";
  const entry = cookieHeader
    .split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${ACTIVE_WORKSPACE_COOKIE}=`));

  if (!entry) return null;

  try {
    const value = decodeURIComponent(entry.slice(ACTIVE_WORKSPACE_COOKIE.length + 1));
    const [organisationId, siteId] = value.split(".");
    return organisationId && siteId ? { organisationId, siteId } : null;
  } catch {
    return null;
  }
}

async function canUseSite(userId: string, organisationId: string, siteId: string, role: string) {
  if (role === "owner" || role === "admin") return true;

  const { data, error } = await serviceSupabase
    .from("site_memberships")
    .select("site_id,site:sites(id,organisation_id)")
    .eq("user_id", userId);

  if (error) throw error;

  const rows = (data ?? []) as unknown as Array<{
    site_id: string;
    site: Relation<{ id: string; organisation_id: string }>;
  }>;

  const assignedInOrganisation = rows.filter(
    (row) => first(row.site)?.organisation_id === organisationId
  );

  return assignedInOrganisation.some((row) => row.site_id === siteId);
}

export async function requireOrganisation(request: Request) {
  const token = request.headers
    .get("authorization")
    ?.replace(/^Bearer\s+/i, "")
    .trim();

  if (!token) {
    throw Object.assign(new Error("Unauthorized"), { status: 401 });
  }

  const { data: authData, error: authError } =
    await serviceSupabase.auth.getUser(token);

  if (authError || !authData.user) {
    throw Object.assign(new Error("Unauthorized"), { status: 401 });
  }

  const requested = requestedWorkspace(request);

  let membershipQuery = serviceSupabase
    .from("organisation_members")
    .select("organisation_id,role")
    .eq("user_id", authData.user.id)
    .order("created_at", { ascending: true });

  if (requested?.organisationId) {
    membershipQuery = membershipQuery.eq(
      "organisation_id",
      requested.organisationId
    );
  }

  const { data: memberships, error: membershipError } = await membershipQuery.limit(1);

  if (membershipError) throw membershipError;

  const membership = memberships?.[0] ?? null;
  if (!membership?.organisation_id) {
    throw Object.assign(
      new Error(
        requested
          ? "You do not have access to the selected organisation"
          : "No organisation membership"
      ),
      { status: 403 }
    );
  }

  let siteQuery = serviceSupabase
    .from("sites")
    .select("id,organisation_id,name,location")
    .eq("organisation_id", membership.organisation_id)
    .order("created_at", { ascending: true });

  if (requested?.siteId) {
    siteQuery = siteQuery.eq("id", requested.siteId);
  } else if (membership.role !== "owner" && membership.role !== "admin") {
    const { data: assigned, error: assignmentError } = await serviceSupabase
      .from("site_memberships").select("site_id")
      .eq("user_id", authData.user.id);
    if (assignmentError) throw assignmentError;
    const assignedIds = (assigned ?? []).map((entry) => entry.site_id);
    if (!assignedIds.length) {
      throw Object.assign(new Error("No restaurant has been assigned to your account."), { status: 403 });
    }
    siteQuery = siteQuery.in("id", assignedIds);
  }

  const { data: sites, error: siteError } = await siteQuery.limit(1);

  if (siteError) throw siteError;

  const site = sites?.[0] ?? null;
  if (!site) {
    throw Object.assign(
      new Error(
        requested
          ? "You do not have access to the selected site"
          : "No site is configured for this organisation"
      ),
      { status: 403 }
    );
  }

  const allowed = await canUseSite(
    authData.user.id,
    membership.organisation_id as string,
    site.id as string,
    membership.role as string
  );

  if (!allowed) {
    throw Object.assign(new Error("You do not have access to the selected site"), {
      status: 403,
    });
  }

  return {
    token,
    user: authData.user,
    organisationId: membership.organisation_id as string,
    siteId: site.id as string,
    role: membership.role as string,
    siteName: site.name as string,
    siteLocation: (site.location as string | null) ?? "",
  };
}

export function authErrorResponse(error: unknown) {
  const err = error as Error & { status?: number };
  const status = err?.status && Number.isInteger(err.status) ? err.status : 500;

  return {
    status,
    message:
      status >= 500
        ? "The server could not complete this request. Please try again or contact support."
        : err?.message || "Unauthorized",
  };
}
