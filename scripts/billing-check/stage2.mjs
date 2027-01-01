import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync('docs/release-candidates/billing-access-stage2.sql', 'utf8');
const rollback = readFileSync('docs/release-candidates/billing-access-stage2-rollback-test-only.sql', 'utf8');
const parentTables = [
  'workspace_state', 'ingredients', 'suppliers', 'supplier_products', 'ingredient_prices',
  'invoices', 'invoice_extraction_jobs', 'compliance_checks', 'compliance_checklist_submissions',
  'inbound_invoice_routes', 'inbound_invoice_emails', 'compliance_equipment', 'compliance_extra_records',
];
const ids = [1, 2, 3, 4].map(n => `10000000-0000-4000-8000-00000000000${n}`);
const [paid, expired, foreign, unlinked] = ids;
const uid = '20000000-0000-4000-8000-000000000001';
const site = '30000000-0000-4000-8000-000000000001';
const elsewhere = '30000000-0000-4000-8000-000000000002';
const rowid = '40000000-0000-4000-8000-000000000001';
const granted = 'SELECT,INSERT,UPDATE,DELETE';
let checks = 0;
const expect = async (db, query, equals) => {
  assert.deepEqual((await db.query(query)).rows, equals);
  checks++;
};
const reject = async (db, sql, rx) => {
  await assert.rejects(db.exec(sql), rx);
  checks++;
};
for (const extensions of [false, true]) {
  const db = new PGlite();
  const tables = extensions ? parentTables : parentTables.slice(0, -2);
  const children = [['invoice_lines','invoice_id','invoices'],
                    ['inbound_invoice_attachments','inbound_email_id','inbound_invoice_emails']];
  const all = [...tables, ...children.map(([t])=>t)];
  await db.exec(`
    create role authenticated; create role anon; create role service_role bypassrls;
    create schema private;
    grant usage on schema private to authenticated;
    create table organisations(id uuid primary key);
    insert into organisations values ${ids.map(id=>`('${id}')`).join(',')};
    create table private.members(user_id uuid, org uuid);
    insert into private.members values ('${uid}','${paid}'), ('${uid}','${expired}'), ('${uid}','${unlinked}');
    create function private.is_org_member(org uuid) returns boolean
      language sql stable security definer set search_path='' as
      $$select exists(select from private.members where user_id=nullif(current_setting('request.jwt.claim.sub',true),'')::uuid and private.members.org=$1)$$;
    revoke all on function private.is_org_member(uuid) from public;
    grant execute on function private.is_org_member(uuid) to authenticated;
    create table billing_access(organisation_id uuid primary key references organisations(id),customer_id text unique not null,valid_until timestamptz,revision bigint not null default 0);
    alter table billing_access enable row level security;
    revoke all on billing_access from public,anon,authenticated;
    grant select,insert,update,delete on billing_access to service_role;
    ${tables.map(t=>`create table ${t}(id uuid,organisation_id uuid,site_id uuid,data text);
      alter table ${t} enable row level security;
      grant ${granted} on ${t} to authenticated,anon;
      grant ${granted} on ${t} to service_role;
      create policy base on ${t} for all to authenticated using (private.is_org_member(organisation_id) and site_id='${site}') with check (private.is_org_member(organisation_id) and site_id='${site}');
      create policy simulated_anon_drift on ${t} for select to anon using (true);
      insert into ${t} values ${ids.map(id=>`('${id}','${id}','${site}','original')`).join(',')}, ('${rowid}','${paid}','${elsewhere}','other site');`).join('\n')}
    ${children.map(([t,col,p])=>`create table ${t}(${col} uuid,data text);
      alter table ${t} enable row level security;
      grant ${granted} on ${t} to authenticated,anon,service_role;
      create policy base on ${t} for all to authenticated using (exists(select from ${p} p where p.id=${col})) with check (exists(select from ${p} p where p.id=${col}));
      create policy simulated_anon_drift on ${t} for select to anon using (true);
      insert into ${t} values ${ids.map(id=>`('${id}','original')`).join(',')}, ('${rowid}','other site');`).join('\n')}
  `);
  // Fail safely and atomically on the real current empty-ledger state.
  await reject(db,migration,/No verified active ledger/);
  await db.exec('rollback');
  await expect(db,"select count(*)::int count from pg_policies where policyname='paid_access'",[{count:0}]);
  await expect(db,"select to_regprocedure('private.has_subscription(uuid)') is null absent",[{absent:true}]);
  await db.exec(`insert into billing_access values
    ('${paid}','cus_Paid',now()+interval '1 day',7),
    ('${expired}','cus_Expired',now()-interval '1 day',8),
    ('${foreign}','cus_Foreign',now()+interval '1 day',9)`);
  const baseline = (await db.query('select * from billing_access order by organisation_id')).rows;
  await db.exec(migration);
  await expect(db,'select * from billing_access order by organisation_id',baseline);
  await expect(db,"select count(*)::int count from pg_policies where policyname in ('paid_access','kommee_billing_deny_anon') and permissive='RESTRICTIVE'",[{count:all.length*2}]);
  await db.exec(`set request.jwt.claim.sub='${uid}'; set role authenticated;`);
  for (const t of tables) {
    await expect(db,`select organisation_id from ${t}`,[{organisation_id:paid}]);
    await expect(db,`with removed as (delete from ${t} where organisation_id='${expired}' returning *) select count(*)::int count from removed`,[{count:0}]);
    await reject(db,`insert into ${t} values ('${expired}','${expired}','${site}','forged')`,/row-level security/);
    await reject(db,`update ${t} set organisation_id='${expired}' where organisation_id='${paid}'`,/row-level security/);
    await db.exec(`update ${t} set data='paid change' where organisation_id='${paid}'`);
    await expect(db,`select data from ${t}`,[{data:'paid change'}]);
  }
  for (const [t,col] of children) {
    await expect(db,`select ${col} from ${t}`,[{[col]:paid}]);
    await reject(db,`insert into ${t} values ('${expired}','forged')`,/row-level security/);
    await reject(db,`update ${t} set ${col}='${foreign}' where ${col}='${paid}'`,/row-level security/);
  }
  await reject(db,'update billing_access set valid_until=now()',/permission denied/);
  await db.exec('reset role; set role anon;');
  for (const t of all) await expect(db,`select count(*)::int count from ${t}`,[{count:0}]);
  await db.exec('reset role; set role service_role;');
  for (const t of all) await expect(db,`select count(*)::int count from ${t}`,[{count:5}]);
  await db.exec('reset role;');
  await reject(db,migration,/Unexpected billing schema/);
  await db.exec('rollback');
  await db.exec(rollback);
  await expect(db,'select * from billing_access order by organisation_id',baseline);
  await expect(db,"select count(*)::int count from pg_policies where policyname in ('paid_access','kommee_billing_deny_anon')",[{count:0}]);
  await db.exec('set role authenticated;');
  await expect(db,'select count(*)::int count from workspace_state',[{count:3}]);
  await db.close();
}
console.log(`PASS ${checks} billing stage-2 checks (empty-ledger refusal, paid/expired/unlinked/nonmember/site isolation, anonymous denial, service role, rollback)`);
