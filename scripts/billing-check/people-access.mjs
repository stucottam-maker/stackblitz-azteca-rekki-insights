import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
const id=n=>'20000000-0000-4000-8000-'+String(n).padStart(12,'0');
const org=id(1),expired=id(2),site=id(3),sibling=id(4),foreign=id(5),owner=id(6),member=id(7),colleague=id(8),support=id(9),manager=id(10),expiredStaff=id(11),siblingStaff=id(12);
const q=s=>db.exec(s);
await q(`
create role authenticated; create role anon; create role service_role bypassrls;
create schema auth; create schema private;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
create table public.sites(id uuid primary key,organisation_id uuid not null);
create table public.organisation_members(organisation_id uuid not null,user_id uuid not null,role text not null,is_staff boolean not null,primary key(organisation_id,user_id));
create table public.site_memberships(site_id uuid not null,user_id uuid not null,role text not null,is_staff boolean not null,primary key(site_id,user_id));
create table public.billing_access(organisation_id uuid primary key,valid_until timestamptz);
create table public.rota_shifts(id uuid primary key default gen_random_uuid(),organisation_id uuid not null,site_id uuid not null,user_id uuid not null,starts_at timestamptz default now(),ends_at timestamptz default now()+interval '1 hour',role_label text default 'Chef',notes text,status text not null default 'draft',created_by uuid not null,created_at timestamptz default now(),updated_at timestamptz default now());
create table public.staff_availability(id uuid primary key default gen_random_uuid(),organisation_id uuid not null,site_id uuid not null,user_id uuid not null,notes text);
create table public.time_off_requests(id uuid primary key default gen_random_uuid(),organisation_id uuid not null,site_id uuid not null,user_id uuid not null,reason text,status text not null default 'pending',reviewed_by uuid,reviewed_at timestamptz,updated_at timestamptz default now());
create table public.time_entries(id uuid primary key default gen_random_uuid(),organisation_id uuid not null,site_id uuid not null,user_id uuid not null);
insert into sites values ('${site}','${org}'),('${sibling}','${org}'),('${foreign}','${expired}');
insert into billing_access values ('${org}',now()+interval '1 day'),('${expired}',now()-interval '1 day');
insert into organisation_members values ('${org}','${owner}','owner',false),('${org}','${member}','member',true),('${org}','${colleague}','member',true),('${org}','${support}','member',false),('${org}','${manager}','manager',true),('${org}','${siblingStaff}','member',true),('${expired}','${expiredStaff}','member',true);
insert into site_memberships values ('${site}','${member}','member',true),('${site}','${colleague}','member',true),('${site}','${support}','member',true),('${site}','${manager}','manager',true),('${sibling}','${siblingStaff}','member',true),('${foreign}','${expiredStaff}','member',true);
insert into rota_shifts(id,organisation_id,site_id,user_id,status,created_by,notes) values
 ('${id(20)}','${org}','${site}','${member}','published','${owner}','private note'),
 ('${id(21)}','${org}','${site}','${colleague}','published','${owner}','private note'),
 ('${id(22)}','${org}','${site}','${colleague}','draft','${owner}','private note'),
 ('${id(23)}','${org}','${site}','${support}','published','${owner}','hidden'),
 ('${id(24)}','${org}','${sibling}','${siblingStaff}','published','${owner}','other site'),
 ('${id(25)}','${expired}','${foreign}','${expiredStaff}','published','${expiredStaff}','expired'),
 ('${id(26)}','${expired}','${site}','${member}','published','${owner}','incorrect tenant');
insert into staff_availability values ('${id(30)}','${org}','${site}','${member}','mine'),('${id(31)}','${org}','${site}','${colleague}','private'),('${id(32)}','${org}','${site}','${support}','hidden');
insert into time_off_requests(id,organisation_id,site_id,user_id,reason,status) values ('${id(40)}','${org}','${site}','${member}','mine','pending'),('${id(41)}','${org}','${site}','${colleague}','private','pending'),('${id(42)}','${org}','${site}','${support}','hidden','pending'),('${id(43)}','${expired}','${foreign}','${expiredStaff}','expired','pending');
insert into time_entries values ('${id(50)}','${org}','${site}','${member}'),('${id(51)}','${org}','${site}','${colleague}'),('${id(52)}','${org}','${site}','${support}');
-- Simulate broad legacy permissive policies so EVERY restriction must be
-- effective independently, including where old tenant predicates were flawed.
${['rota_shifts','staff_availability','time_off_requests','time_entries'].map(t=>`alter table ${t} enable row level security; create policy legacy on ${t} for all to authenticated using (true) with check (true); grant select,insert,update,delete on ${t} to authenticated; grant select,insert,update,delete on ${t} to service_role;`).join('\n')}
grant select,insert,update,delete on time_off_requests to anon;
`);
await q(readFileSync('docs/release-candidates/people-access-v2.sql','utf8'));
let checks=0;
const as=async u=>{await q('reset role; set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[u]);};
const rows=async table=>(await db.query('select id from '+table+' order by id')).rows.map(r=>r.id);
const eq=(a,b)=>{assert.deepEqual(a,b);checks++};
const deny=async(fn,pattern=/permission denied|row-level security/)=>{await assert.rejects(fn,pattern);checks++};
await as(member);
eq(await rows('rota_shifts'),[id(20),id(21)]);
eq(await rows('staff_availability'),[id(30)]);
eq(await rows('time_off_requests'),[id(40)]);
eq(await rows('time_entries'),[id(50)]);
await deny(()=>q('select notes from rota_shifts'));
await deny(()=>q('select created_by from rota_shifts'));
await deny(()=>q(`insert into rota_shifts(organisation_id,site_id,user_id,created_by) values ('${org}','${site}','${member}','${member}')`));
await deny(()=>q(`insert into staff_availability(organisation_id,site_id,user_id,notes) values ('${org}','${site}','${colleague}','spoof')`));
await deny(()=>q(`insert into staff_availability(organisation_id,site_id,user_id,notes) values ('${expired}','${site}','${member}','wrong org')`));
await deny(()=>q(`insert into time_off_requests(organisation_id,site_id,user_id,status) values ('${org}','${site}','${member}','approved')`));
await deny(()=>q(`insert into time_off_requests(organisation_id,site_id,user_id,reviewed_by) values ('${org}','${site}','${member}','${member}')`));
await deny(()=>q(`insert into time_entries(organisation_id,site_id,user_id) values ('${org}','${site}','${member}')`));
eq((await db.query(`update time_entries set user_id='${colleague}' where id='${id(50)}' returning id`)).rows,[]);
eq((await db.query(`delete from time_entries where id='${id(50)}' returning id`)).rows,[]);
eq((await db.query(`update time_off_requests set status='approved' where id='${id(40)}' returning id`)).rows,[]);
await as(support);
eq(await rows('rota_shifts'),[]);eq(await rows('time_off_requests'),[]);eq(await rows('staff_availability'),[]);eq(await rows('time_entries'),[]);
await as(expiredStaff);
eq(await rows('rota_shifts'),[]);eq(await rows('time_off_requests'),[]);
await deny(()=>q(`insert into time_off_requests(organisation_id,site_id,user_id) values ('${expired}','${foreign}','${expiredStaff}')`));
await as(manager);
eq(await rows('rota_shifts'),[id(20),id(21),id(22)]);
eq(await rows('staff_availability'),[id(30),id(31)]);
eq(await rows('time_off_requests'),[id(40),id(41)]);
await deny(()=>q(`update rota_shifts set user_id='${colleague}' where id='${id(20)}'`));
await deny(()=>q(`update time_off_requests set reason='replaced' where id='${id(40)}'`));
await deny(()=>q(`insert into rota_shifts(organisation_id,site_id,user_id,created_by) values ('${org}','${site}','${support}','${manager}')`));
await deny(()=>q(`insert into rota_shifts(organisation_id,site_id,user_id,created_by) values ('${org}','${sibling}','${siblingStaff}','${manager}')`));
await as(owner); // no site assignment, account is support-only but may manage both sites
eq(await rows('rota_shifts'),[id(20),id(21),id(22),id(24)]);
await deny(()=>q(`insert into rota_shifts(organisation_id,site_id,user_id,created_by) values ('${org}','${site}','${owner}','${owner}')`));
await deny(()=>q(`insert into rota_shifts(organisation_id,site_id,user_id,created_by) values ('${org}','${site}','${colleague}','${manager}')`));
const inserted=await db.query(`insert into rota_shifts(organisation_id,site_id,user_id,created_by,notes) values ('${org}','${site}','${colleague}','${owner}','note') returning id`);assert.equal(inserted.rows.length,1);checks++;
eq((await db.query(`update rota_shifts set status='published' where id='${id(22)}' returning id`)).rows,[{id:id(22)}]);
const review=await db.query(`update time_off_requests set status='approved',reviewed_by='${member}',reviewed_at='1900-01-01' where id='${id(40)}' returning reviewed_by,reviewed_at,reason`);
assert.equal(review.rows[0].reviewed_by,owner);assert.equal(review.rows[0].reason,'mine');assert.ok(Math.abs(Date.parse(review.rows[0].reviewed_at)-Date.now())<10000);checks++;
eq((await db.query(`update time_off_requests set status='declined' where id='${id(40)}' returning id`)).rows,[]);
await q('reset role; set role anon');
await deny(()=>q('select * from time_off_requests'));
await q('reset role');
await assert.doesNotReject(q(readFileSync('docs/release-candidates/people-access-v2-rollback-test-only.sql','utf8')));checks++;
assert.equal((await db.query('select count(*)::int n from time_off_requests')).rows[0].n,4);checks++;
await db.close();
console.log('PASS',checks,'People database access checks (synthetic fixtures, restrictive policies, privacy, review audit, rollback)');
