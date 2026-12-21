// Real serverAuth source with in-memory Supabase boundary. No network or credentials.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const dir=mkdtempSync(join(tmpdir(),'kommee-workspace-'));
after(()=>rmSync(dir,{recursive:true,force:true}));
const original=readFileSync(new URL('../app/lib/serverAuth.ts',import.meta.url),'utf8');
assert.ok(original.includes('from "@supabase/supabase-js"')&&original.includes('from "./kommeeSupabase"'));
writeFileSync(join(dir,'auth.mts'),original.replace('from "@supabase/supabase-js"','from "./mock.mjs"').replace('from "./kommeeSupabase"','from "./mock.mjs"'));
writeFileSync(join(dir,'mock.mjs'),`
let state, queries;
export function reset(next){state=next;queries=[];}
export function log(){return queries;}
export function requireKommeeSupabaseUrl(){return 'https://example.invalid';}
export function createClient(){return {auth:{getUser:async token=> token==='valid'?{data:{user:{id:'user'}},error:null}:{data:{user:null},error:{message:'unauthorised'}}},from:table=>new Query(table)};}
class Query {
 constructor(table){this.table=table;this.filters=[];}
 select(){return this;} eq(k,v){this.filters.push([k,[v]]);return this;} in(k,v){this.filters.push([k,v]);return this;} order(){return this;}
 async limit(n){return this.result(n);}
 then(resolve,reject){return this.result(Infinity).then(resolve,reject);}
 async result(n){queries.push({table:this.table,filters:this.filters});if(state.errorTable===this.table)return {data:null,error:new Error('simulated query failure')};return {data:state[this.table].filter(r=>this.filters.every(([k,vs])=>vs.includes(r[k]))).slice(0,n),error:null};}
}
`);
process.env.SUPABASE_SERVICE_ROLE_KEY='mock-only';
const {requireOrganisation}=await import(pathToFileURL(join(dir,'auth.mts')).href);
const {reset,log}=await import(pathToFileURL(join(dir,'mock.mjs')).href);
const org='10000000-0000-4000-8000-000000000001', otherOrg='10000000-0000-4000-8000-000000000002';
const a='20000000-0000-4000-8000-000000000001', b='20000000-0000-4000-8000-000000000002', foreign='20000000-0000-4000-8000-000000000003';
function scenario({role='member',assigned=[b],...rest}={}){reset({billing_access:[{organisation_id:org,valid_until:'2099-01-01'}],organisation_members:[{user_id:'user',organisation_id:org,role}],sites:[{id:a,organisation_id:org,name:'A'},{id:b,organisation_id:org,name:'B'},{id:foreign,organisation_id:otherOrg,name:'C'}],site_memberships:assigned.map(site_id=>({user_id:'user',site_id,site:{id:site_id,organisation_id:site_id===foreign?otherOrg:org}})),...rest});}
const req=(cookie,token='valid')=>new Request('https://example.invalid/api/orders',{headers:{...(token?{authorization:'Bearer '+token}:{}),...(cookie!==undefined?{cookie}:{})}});
const selection=(o,s)=>`kommee_workspace=${o}.${s}`;
const fail=(promise,status)=>assert.rejects(promise,e=>e.status===status);
test('missing token rejected before workspace queries',async()=>{scenario();await fail(requireOrganisation(req(undefined,null)),401);assert.equal(log().length,0);});
test('invalid token rejected before workspace queries',async()=>{scenario();await fail(requireOrganisation(req(undefined,'wrong')),401);assert.equal(log().length,0);});
test('default non-admin selection chooses explicitly assigned site, not earlier site',async()=>{scenario();assert.equal((await requireOrganisation(req())).siteId,b);});
test('unassigned member is denied',async()=>{scenario({assigned:[]});await fail(requireOrganisation(req()),403);});
test('explicit assigned site accepted',async()=>{scenario();assert.equal((await requireOrganisation(req(selection(org,b)))).siteId,b);});
test('explicit sibling site denied',async()=>{scenario();await fail(requireOrganisation(req(selection(org,a))),403);});
test('foreign organisation cookie denied',async()=>{scenario();await fail(requireOrganisation(req(selection(otherOrg,foreign))),403);});
test('foreign site assignment is not accepted in current organisation',async()=>{scenario({assigned:[foreign]});await fail(requireOrganisation(req()),403);});
test('owner can select any site in own organisation',async()=>{scenario({role:'owner',assigned:[]});assert.equal((await requireOrganisation(req(selection(org,a)))).siteId,a);});
test('owner cannot select foreign site with own organisation',async()=>{scenario({role:'owner',assigned:[]});await fail(requireOrganisation(req(selection(org,foreign))),403);});
test('admin can select own site with no assignment',async()=>{scenario({role:'admin',assigned:[]});assert.equal((await requireOrganisation(req(selection(org,b)))).siteId,b);});
test('malformed selection is not silently defaulted',async()=>{scenario();await fail(requireOrganisation(req('kommee_workspace=bogus')),400);assert.equal(log().length,0);});
test('encoded garbage is rejected',async()=>{scenario();await fail(requireOrganisation(req('kommee_workspace=%ZZ')),400);});
test('extra cookie segments rejected',async()=>{scenario();await fail(requireOrganisation(req(selection(org,b)+'.extra')),400);});
test('ambiguous duplicate cookies rejected',async()=>{scenario();await fail(requireOrganisation(req(selection(org,b)+'; '+selection(org,a))),400);});
test('site assignment query failure does not grant access',async()=>{scenario({errorTable:'site_memberships'});await assert.rejects(requireOrganisation(req()),/simulated query failure/);});
test('missing subscription denied',async()=>{scenario({billing_access:[]});await fail(requireOrganisation(req()),402);});
test('expired access denied',async()=>{scenario({billing_access:[{organisation_id:org,valid_until:'2020-01-01'}]});await fail(requireOrganisation(req()),402);});
test('other tenant subscription cannot grant access',async()=>{scenario({billing_access:[{organisation_id:otherOrg,valid_until:'2099-01-01'}]});await fail(requireOrganisation(req()),402);});
test('billing outage fails closed',async()=>{scenario({errorTable:'billing_access'});await fail(requireOrganisation(req()),503);});
