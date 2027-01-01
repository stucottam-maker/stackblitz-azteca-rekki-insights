import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const dir=mkdtempSync(join(tmpdir(),'kommee-people-'));
after(()=>rmSync(dir,{recursive:true,force:true}));
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
writeFileSync(join(dir,'access.mts'),read('app/lib/peopleAccess.ts'));
writeFileSync(join(dir,'route.mts'),read('app/api/people/route.ts')
  .replace('from "next/server"','from "./mock.mjs"')
  .replace('from "@supabase/supabase-js"','from "./mock.mjs"')
  .replace('from "../../lib/serverAuth"','from "./mock.mjs"')
  .replace('from "../../lib/kommeeSupabase"','from "./mock.mjs"')
  .replace('from "../../lib/peopleAccess"','from "./access.mts"'));
writeFileSync(join(dir,'mock.mjs'),`
let state, logs;
export function reset(value){state=value;logs=[];}
export function events(){return logs;}
export const NextResponse={json:(body,options)=>Response.json(body,options)};
export function requireKommeeSupabaseUrl(){return 'https://test.invalid';}
export async function requireOrganisation(){if(state.error)throw Object.assign(new Error('Access denied'),{status:state.error});return state.context;}
export const serviceSupabase={from:table=>new Query(table,'service'),rpc:async(name,args)=>{logs.push({rpc:name,args});return state.rpcResult||{data:'10000000-0000-4000-8000-000000000011',error:null};}};
export function createClient(_url,_key,options){logs.push({token:options.global.headers.Authorization});return {from:table=>new Query(table,'user')};}
class Query {
 constructor(table,actor){this.table=table;this.actor=actor;this.filters=[];this.mode='select';}
 select(){return this;} eq(k,v){this.filters.push(row=>row[k]===v);return this;} in(k,v){this.filters.push(row=>v.includes(row[k]));return this;}
 match(o){for(const [k,v] of Object.entries(o))this.eq(k,v);return this;}
 gte(k,v){this.filters.push(row=>row[k]>=v);return this;} lt(k,v){this.filters.push(row=>row[k]<v);return this;}
 order(){return this;} limit(n){this.max=n;return this;}
 insert(value){this.mode='insert';this.value=value;return this;} update(value){this.mode='update';this.value=value;return this;} upsert(value){this.mode='upsert';this.value=value;return this;} single(){this.one=true;return this;}
 then(resolve,reject){return this.result().then(resolve,reject);}
 async result(){logs.push({table:this.table,actor:this.actor,mode:this.mode,value:this.value});
 const matching=(state[this.table]||[]).filter(row=>this.filters.every(f=>f(row))).slice(0,this.max);
 const rows=['insert','upsert'].includes(this.mode)?[{id:'created',...this.value}]:matching;
 return {data:this.one?rows[0]:rows,error:null};}
}
`);
const {GET,POST}=await import(pathToFileURL(join(dir,'route.mts')).href);
const {reset,events}=await import(pathToFileURL(join(dir,'mock.mjs')).href);
const id=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const org=id(1),site=id(2),foreign=id(3),user=id(4),chef=id(5),support=id(6),draft=id(7),published=id(8),other=id(9);
const reg=(user_id,role='member',is_staff=true)=>({user_id,role,is_staff});
const scope={organisation_id:org,site_id:site};
function scenario(role='member',error,extra={}){reset({
 context:{organisationId:org,siteId:site,user:{id:user},token:'test-token',role},error,
 organisation_members:[{organisation_id:org,...reg(user,role,role!=='owner')},{organisation_id:org,...reg(chef)},{organisation_id:org,...reg(support,'member',false)}],
 site_memberships:[{site_id:site,...reg(user,role)},{site_id:site,...reg(chef)},{site_id:site,...reg(support)},{site_id:foreign,...reg(other)}],
 profiles:[{id:user,full_name:'Me'},{id:chef,full_name:'Chef'},{id:support,full_name:'Non-staff'}],
 rota_shifts:[
 {...scope,id:draft,user_id:chef,status:'draft',starts_at:'2026-12-28T09:00:00.000Z'},
 {...scope,id:published,user_id:chef,status:'published',starts_at:'2026-12-28T09:00:00.000Z'},
 {...scope,id:other,user_id:support,status:'published',starts_at:'2026-12-28T09:00:00.000Z'},
 {...scope,site_id:foreign,id:other,user_id:chef,status:'published',starts_at:'2026-12-28T09:00:00.000Z'}],
 staff_availability:[{...scope,user_id:chef,availability_date:'2026-12-29',notes:'Private'}],
 time_off_requests:[{...scope,user_id:chef,reason:'Private',id:id(10),status:'pending'}],
 time_entries:[{...scope,user_id:user,id:id(11)},{...scope,user_id:chef,id:id(12)}],...extra
});}
function get(siteId=site){return GET(new Request('https://test.invalid/api/people?'+new URLSearchParams({organisationId:org,siteId,from:'2026-12-28T00:00:00.000Z',to:'2027-01-04T00:00:00.000Z',firstDay:'2026-12-28',lastDay:'2027-01-04'})));}
function post(body){return POST(new Request('https://test.invalid/api/people',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({organisationId:org,siteId:site,...body})}));}
test('unpaid account denied before people queries',async()=>{scenario('member',402);assert.equal((await get()).status,402);assert.deepEqual(events(),[]);});
test('selected foreign workspace denied before people queries',async()=>{scenario();assert.equal((await get(foreign)).status,403);assert.deepEqual(events(),[]);});
test('staff sees only published in-scope ordinary staff shifts and own private records',async()=>{scenario();const r=await get();assert.equal(r.status,200);const data=await r.json();assert.deepEqual(data.shifts.map(x=>x.id),[published]);assert.deepEqual(data.team.map(x=>x.user_id),[user,chef]);assert.deepEqual(data.availability,[]);assert.deepEqual(data.timeOff,[]);assert.deepEqual(data.entries.map(x=>x.user_id),[user]);});
test('support-only owner can see manager view but is not a staff member',async()=>{scenario('owner');const data=await (await get()).json();assert.equal(data.canManage,true);assert.equal(data.canWork,false);assert.deepEqual(data.team.map(x=>x.user_id),[chef]);assert.deepEqual(data.shifts.map(x=>x.id),[draft,published]);assert.deepEqual(data.entries,[]);});
test('employee cannot publish rota and no write is issued',async()=>{scenario();assert.equal((await post({action:'publishRota',ids:[draft]})).status,403);assert.equal(events().filter(e=>e.mode==='update').length,0);});
test('owner cannot create a shift for hidden support account',async()=>{scenario('owner');assert.equal((await post({action:'createShift',userId:support,startsAt:'2026-12-28T09:00:00Z',endsAt:'2026-12-28T17:00:00Z',roleLabel:'Chef',notes:''})).status,400);assert.equal(events().filter(e=>e.mode==='insert').length,0);});
test('valid manager shift is written with verified user token and scoped identifiers',async()=>{scenario('owner');assert.equal((await post({action:'createShift',userId:chef,startsAt:'2026-12-28T09:00:00Z',endsAt:'2026-12-28T17:00:00Z',roleLabel:'Chef',notes:''})).status,200);const write=events().find(e=>e.mode==='insert');assert.equal(write.actor,'user');assert.equal(write.value.organisation_id,org);assert.equal(write.value.site_id,site);assert.equal(write.value.created_by,user);assert.equal(write.value.status,'draft');assert.equal(events().find(e=>e.token).token,'Bearer test-token');});
test('attendance action rejected, no time entry write',async()=>{scenario();assert.equal((await post({action:'clockIn'})).status,400);assert.equal(events().filter(e=>e.table==='time_entries').length,0);});


const location={latitude:51.5,longitude:-0.1,accuracy:10};
test('attendance unavailable until an enabled site is configured',async()=>{scenario();assert.equal((await (await get()).json()).attendanceReady,false);scenario('member',undefined,{site_attendance_settings:[{site_id:site,enabled:true}]});assert.equal((await (await get()).json()).attendanceReady,true);});
test('support-only manager cannot clock in',async()=>{scenario('owner');assert.equal((await post({action:'clockAttendance',direction:'in',...location})).status,403);assert.equal(events().filter(e=>e.rpc).length,0);});
test('invalid or imprecise GPS does not reach RPC',async()=>{scenario();assert.equal((await post({action:'clockAttendance',direction:'in',...location,accuracy:80})).status,400);assert.equal(events().filter(e=>e.rpc).length,0);});
test('clock action binds verified user/site and never sends client timestamps',async()=>{scenario();const r=await post({action:'clockAttendance',direction:'in',...location,userId:chef,clockedInAt:'1900-01-01'});assert.equal(r.status,200);const event=events().find(e=>e.rpc);assert.equal(event.rpc,'kommee_clock_attendance');assert.deepEqual(event.args,{p_organisation_id:org,p_site_id:site,p_user_id:user,p_action:'in',p_expected_entry_id:null,p_latitude:51.5,p_longitude:-0.1,p_accuracy:10});assert.equal(events().filter(e=>e.mode==='insert'||e.mode==='update').length,0);});
test('clock out requires exact entry id',async()=>{scenario();assert.equal((await post({action:'clockAttendance',direction:'out',...location})).status,400);assert.equal(events().filter(e=>e.rpc).length,0);const r=await post({action:'clockAttendance',direction:'out',entryId:id(11),...location});assert.equal(r.status,200);assert.equal(events().find(e=>e.rpc).args.p_expected_entry_id,id(11));});
test('database outside-zone and stale entry failures fail closed',async()=>{for(const [msg,status] of [['attendance_outside_zone',403],['attendance_stale_entry',409],['missing RPC',503]]){scenario('member',undefined,{rpcResult:{data:null,error:{message:msg}}});const r=await post({action:'clockAttendance',direction:'in',...location});assert.equal(r.status,status);assert.equal((await r.json()).ok,undefined);}});
test('RPC without a valid entry ID is not a successful clock',async()=>{scenario('member',undefined,{rpcResult:{data:null,error:null}});assert.equal((await post({action:'clockAttendance',direction:'in',...location})).status,503);});
