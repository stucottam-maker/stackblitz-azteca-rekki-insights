export type PeopleMembership = { user_id: string; role: string; is_staff: boolean | null };

export function peoplePermissions(userId: string, orgRole: string, orgMembers: PeopleMembership[], siteMembers: PeopleMembership[]) {
  const staff = new Set(orgMembers.filter(member => member.is_staff === true).map(member => member.user_id));
  const team = siteMembers.filter(member => member.is_staff === true && staff.has(member.user_id));
  const canManage = ["owner", "admin", "manager"].includes(orgRole) ||
    siteMembers.some(member => member.user_id === userId && member.role === "manager");
  const canWork = team.some(member => member.user_id === userId);
  return { team, canManage, canWork };
}

export function validUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function validDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validTime(value: unknown): value is string {
  return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}


export function validAttendanceCoordinates(latitude: unknown, longitude: unknown, accuracy: unknown): boolean {
  return typeof latitude === "number" && Number.isFinite(latitude) && latitude >= -90 && latitude <= 90 &&
    typeof longitude === "number" && Number.isFinite(longitude) && longitude >= -180 && longitude <= 180 &&
    typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy > 0 && accuracy <= 50;
}
