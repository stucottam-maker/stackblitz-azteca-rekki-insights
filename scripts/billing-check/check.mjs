import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
for (const extensions of [false, true]) {
const db = new PGlite();
const a='10000000-0000-4000-8000-000000000001', b='10000000-0000-4000-8000-000000000002';
const foreign='10000000-0000-4000-8000-000000000003';
const tables = 'workspace_state ingredients suppliers supplier_products ingredient_prices invoices invoice_extraction_jobs compliance_checks compliance_checklist_submissions inbound_invoice_routes inbound_invoice_emails compliance_equipment compliance_extra_records'.split(' ');
if (!extensions) tables.splice(-2);
tables.push('rota_shifts','staff_availability','time_entries','time_off_requests');
const children=['invoice_lines','inbound_invoice_attachments'];
await db.exec(`create role authenticated; create role anon; create role service_role; create schema private;
create function private.is_org_member(org uuid) returns boolean language sql as 'select org <> ''${foreign}''::uuid';
create table organisations(id uuid primary key);
insert into organisations values ('${a}'),('${b}'),('${foreign}');
create table invoice_lines(invoice_id uuid);
create table inbound_invoice_attachments(inbound_email_id uuid);
${children.map(t=>`create policy base on ${t} for all to authenticated using (true);
insert into ${t} values ('${a}'),('${b}'),('${foreign}');`).join('\n')}
${tables.map(t=>`create table ${t}(id uuid,organisation_id uuid);
create policy base on ${t} for all to authenticated using (true);
insert into ${t} values ('${a}','${a}'),('${b}','${b}'),('${foreign}','${foreign}');`).join('\n')}
grant all on all tables in schema public to authenticated;`);
await db.exec(readFileSync('supabase/migrations/20261221120000_stripe_access.sql','utf8'));
const enforcement=readFileSync('docs/release-candidates/billing-enforcement.sql','utf8');
await assert.rejects(db.exec(enforcement),/Reconcile unmapped restaurants/);
await db.exec('rollback');
await db.exec(`insert into billing_access(organisation_id,customer_id,valid_until) values ('${a}','cus_A',now()+interval '1 day'),('${b}','cus_B',now()-interval '1 day'),('${foreign}','cus_C',now()+interval '1 day');`);
await db.exec(enforcement);
await db.exec('set role authenticated');
for (const t of tables) {
  assert.deepEqual((await db.query('select organisation_id from '+t)).rows,[{organisation_id:a}]);
  await assert.rejects(db.exec(`insert into ${t} values ('${foreign}','${foreign}')`),/row-level security/);
  await assert.rejects(db.exec(`insert into ${t} values ('${b}','${b}')`),/row-level security/);
}
for (const t of children) {
  assert.deepEqual((await db.query('select * from '+t)).rows.map(row=>Object.values(row)[0]),[a]);
  await assert.rejects(db.exec(`insert into ${t} values ('${foreign}')`),/row-level security/);
  await assert.rejects(db.exec(`insert into ${t} values ('${b}')`),/row-level security/);
}
await assert.rejects(db.exec('update billing_access set valid_until=now()'),/permission denied/);
console.log('PASS',tables.length+children.length,'tables: active member allowed, expired and foreign access blocked, billing tamper denied');
await db.close();
}
