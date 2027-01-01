import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();const id=n=>'30000000-0000-4000-8000-'+String(n).padStart(12,'0');
const org=id(1),unpaid=id(2),site=id(3),foreign=id(4),staff=id(5),manager=id(6),support=id(7),excluded=id(8),expired=id(9);
const q=s=>db.exec(s);
await q(`
create role authenticated;create role anon;create role service_role bypassrls;create schema private;create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;
create table sites(id uuid primary key,organisation_id uuid not null);
create table billing_access(organisation_id uuid primary key,valid_until timestamptz);
create table organisation_members(organisation_id uuid,user_id uuid,role text,is_staff boolean);
create table site_memberships(site_id uuid,user_id uuid,role text,is_staff boolean);
create table connect_access(site_id uuid,user_id uuid);
create table connect_channels(id uuid primary key,site_id uuid,kind text,name text);
create table connect_channel_members(site_id uuid,channel_id uuid,user_id uuid);
create table connect_messages(id uuid primary key,site_id uuid,channel_id uuid,sender_id uuid,body text);
insert into sites values ('${site}','${org}'),('${foreign}','${unpaid}');
insert into billing_access values ('${org}',now()+interval '1 day'),('${unpaid}',now()-interval '1 day');
insert into organisation_members values ('${org}','${staff}','member',true),('${org}','${manager}','manager',true),('${org}','${support}','owner',false),('${org}','${excluded}','member',true),('${unpaid}','${expired}','member',true);
insert into site_memberships values ('${site}','${staff}','member',true),('${site}','${manager}','manager',true),('${site}','${support}','member',true),('${site}','${excluded}','member',true),('${foreign}','${expired}','member',true);
insert into connect_access values ('${site}','${staff}'),('${site}','${manager}'),('${site}','${support}'),('${foreign}','${expired}');
insert into connect_channels values ('${id(20)}','${site}','general','General'),('${id(21)}','${site}','announcement','Announcements'),('${id(22)}','${site}','management','Management'),('${id(23)}','${site}','department','Kitchen'),('${id(24)}','${site}','direct','Private'),('${id(25)}','${foreign}','general','Other site');
insert into connect_channel_members values ('${site}','${id(23)}','${staff}'),('${site}','${id(24)}','${manager}'),('${foreign}','${id(25)}','${staff}');
${[20,21,22,23,24,25].map(n=>`insert into connect_messages values ('${id(n+10)}','${n===25?foreign:site}','${id(n)}','${manager}','synthetic');`).join('\n')}
-- Broad permissive policies emulate privilege drift and the legacy OR bug.
${['connect_access','connect_channels','connect_channel_members','connect_messages'].map(t=>`alter table ${t} enable row level security;create policy old_allow on ${t} for all to authenticated using(true) with check(true);grant select,insert,update,delete on ${t} to authenticated;grant select on ${t} to anon;grant select,insert,update,delete on ${t} to service_role;`).join('\n')}
`);
await q(readFileSync('docs/release-candidates/connect-access-v1.sql','utf8'));
let checks=0;const eq=(a,b)=>{assert.deepEqual(a,b);checks++};const deny=async (fn,re=/permission denied|row-level security/)=>{await assert.rejects(fn,re);checks++};
const as=async u=>{await q('reset role;set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[u]);};
const column=async (t,c)=>(await db.query('select '+c+' from '+t+' order by '+c)).rows.map(r=>r[c]);
await as(staff);eq(await column('connect_access','user_id'),[staff]);eq(await column('connect_channel_members','channel_id'),[id(23)]);eq(await column('connect_channels','id'),[id(20),id(21),id(23)]);eq(await column('connect_messages','id'),[id(30),id(31),id(33)]);
await deny(()=>q(`insert into connect_messages values ('${id(50)}','${site}','${id(20)}','${staff}','unreviewed send')`));
await deny(()=>q(`insert into connect_access values ('${site}','${excluded}')`));await deny(()=>q('delete from connect_messages'));await deny(()=>q("update connect_channels set name='changed'"));
await as(manager);eq(await column('connect_access','user_id'),[manager]);eq(await column('connect_channels','id'),[id(20),id(21),id(22),id(24)]);eq(await column('connect_messages','id'),[id(30),id(31),id(32),id(34)]);
for (const actor of [support,excluded,expired]){await as(actor);for(const table of ['connect_access','connect_channels','connect_channel_members','connect_messages']){eq((await db.query('select * from '+table)).rows,[]);}}
await q('reset role;grant insert on connect_messages to authenticated');await as(staff);await deny(()=>q(`insert into connect_messages values ('${id(50)}','${site}','${id(20)}','${staff}','drift attempt')`),/row-level security/);
await q('reset role;set role anon');await deny(()=>q('select * from connect_access'));
await q('reset role');await q(readFileSync('docs/release-candidates/connect-access-v1-rollback-test-only.sql','utf8'));checks++;
assert.equal((await db.query('select count(*)::int n from connect_messages')).rows[0].n,6);checks++;
await db.close();console.log('PASS',checks,'Connect entitlement checks (synthetic, staff/access/billing/channel restrictions)');
