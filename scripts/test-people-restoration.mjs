import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { peoplePermissions, validDay, validTime, validUuid, validAttendanceCoordinates } from "../app/lib/peopleAccess.ts";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const member = (user_id, role = "member", is_staff = true) => ({ user_id, role, is_staff });
test("support-only founder can manage but cannot appear in staff roster", () => {
  const permissions = peoplePermissions("founder", "owner", [member("founder", "owner", false), member("chef")], [member("founder", "owner"), member("chef")]);
  assert.equal(permissions.canManage, true); assert.equal(permissions.canWork, false);
  assert.deepEqual(permissions.team.map(x => x.user_id), ["chef"]);
});
test("staff must be explicitly assigned in both organisation and site", () => {
  const result = peoplePermissions("chef", "member", [member("chef"), member("other"), member("support", "member", false)], [member("chef"), member("foreign"), member("support"), member("other", "member", false)]);
  assert.equal(result.canManage, false); assert.equal(result.canWork, true);
  assert.deepEqual(result.team.map(x => x.user_id), ["chef"]);
});
test("site manager has manager permission, ordinary member does not", () => {
  assert.equal(peoplePermissions("m", "member", [member("m")], [member("m", "manager")]).canManage, true);
  assert.equal(peoplePermissions("m", "member", [member("m")], [member("m")]).canManage, false);
});
test("input validation rejects impossible dates and invalid IDs/times", () => {
  assert.equal(validDay("2026-02-30"), false); assert.equal(validDay("2024-02-29"), true);
  assert.equal(validTime("24:00"), false); assert.equal(validTime("09:30"), true);
  assert.equal(validUuid("not-an-id"), false);
});
test("navigation includes People in sidebar, phone More and both dashboards", () => {
  const sidebar = read("app/components/Sidebar.tsx"), dashboard = read("app/page.tsx");
  assert.match(sidebar, /"People & Rotas", "\/people"/);
  assert.match(sidebar, /mobileMoreNames = \["People & Rotas"/);
  assert.equal([...dashboard.matchAll(/href="\/people"/g)].length, 2);
});
test("People frontend never writes directly to database; legacy attendance is fail-closed", () => {
  const p = read("app/people/page.tsx"), route = read("app/api/people/route.ts");
  assert.doesNotMatch(p, /supabase\.from\(/);
  assert.match(p, /Secure attendance is temporarily unavailable/);
  assert.doesNotMatch(route, /from\("time_entries"\)\.(?:insert|update|upsert|delete)/);
  assert.match(route, /requireOrganisation\(request\)/);
  assert.match(route, /context\.organisationId !== organisationId \|\| context\.siteId !== siteId/);
  assert.match(route, /if \(!canManage\) shifts = shifts\.eq\("status", "published"\)/);
  assert.match(route, /availability = availability\.eq\("user_id", user\.id\); leave = leave\.eq\("user_id", user\.id\)/);
});


test("GPS validation is fail-closed on ranges, types and precision", () => {
  assert.equal(validAttendanceCoordinates(51.5,-0.1,5),true);
  for(const args of [[91,0,5],[0,181,5],[0,0,0],[0,0,51],[NaN,0,5],[0,Infinity,5],["51",0,5]]) assert.equal(validAttendanceCoordinates(...args),false);
});
