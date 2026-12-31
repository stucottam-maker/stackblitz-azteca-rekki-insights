// Focused mocked regression; run with Node 22.18+ or 24:
// node --experimental-strip-types --test scripts/test-team-invite.mjs
// No network, Supabase access or email sending.
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const dir=mkdtempSync(join(tmpdir(),'kommee-team-test-'));
after(()=>rmSync(dir,{recursive:true,force:true}));
const route=readFileSync(new URL('../app/api/team/route.ts',import.meta.url),'utf8');
const nextImport='import { NextResponse } from "next/server";';
const authImport='from "../../lib/serverAuth";';
assert.ok(route.includes(nextImport)&&route.includes(authImport),'Route imports changed; review mock harness.');
writeFileSync(join(dir,'route-test.mts'),route.replace(nextImport,'import { NextResponse } from "./stubs.mjs";').replace(authImport,'from "./stubs.mjs";'));
writeFileSync(join(dir,'stubs.mjs'),"export const NextResponse = { json: (body, init) => Response.json(body, init) };\nlet config, events;\nexport function reset(scenario={}) {\n  config={actorRole:\"owner\",org: {role:\"member\",is_staff:true},site:{role:\"member\",is_staff:true},owners:1,...scenario}; events=[];\n}\nexport function writes(){return events.filter(x=>x.op!==\"select\");}\nexport async function requireOrganisation(){return {organisationId:\"org\",role:config.actorRole,user:{id:\"actor\"}};}\nexport function authErrorResponse(error){return {status:error.status??500,message:error.message??\"error\"};}\nclass Query {\n constructor(table){this.table=table;this.op=\"select\";this.filters=[];}\n select(cols,opts){this.cols=cols;this.opts=opts;return this;}\n eq(k,v){this.filters.push([k,v]);return this;}\n order(){return this;}\n in(){return this;}\n limit(){return this;}\n upsert(body,opts){this.op=\"upsert\";this.body=body;this.upsertOpts=opts;return this;}\n insert(body){this.op=\"insert\";this.body=body;return this;}\n update(body){this.op=\"update\";this.body=body;return this;}\n delete(){this.op=\"delete\";return this;}\n maybeSingle(){return this.exec();}\n then(ok,err){return this.exec().then(ok,err);}\n async exec(){\n  events.push({table:this.table,op:this.op,body:this.body,options:this.upsertOpts,filters:this.filters});\n  if(this.op!==\"select\"){\n    if(this.op===\"insert\"&&this.table===config.conflictTable)return {error:{code:\"23505\"}};\n    if(this.op===\"update\"&&this.table===\"organisation_members\")return {data:config.staleRole?null:{user_id:\"target\"},error:null};\n    return {data:null,error:null};\n  }\n  if(this.table===\"sites\")return {data:[{id:\"site\",name:\"Test\"}],error:null};\n  if(this.table===\"organisation_members\"&&this.opts?.count)return {count:config.owners,error:null};\n  if(this.table===\"organisation_members\")return {data:config.org,error:null};\n  if(this.table===\"site_memberships\")return {data:config.site,error:null};\n  return {data:[],error:null};\n }\n}\nexport const serviceSupabase = {\n from:table=>new Query(table),\n auth:{admin:{listUsers:async()=>({data:{users:[{id:\"target\",email:\"member@example.invalid\",user_metadata:{full_name:\"Existing User\"}}]},error:null}),inviteUserByEmail:async()=>{throw Error(\"External email prohibited in mock\");}}},\n rpc:async()=>{throw Error(\"Unexpected RPC in mock\");}\n};\n");
const {POST,PATCH}=await import(pathToFileURL(join(dir,'route-test.mts')).href);
const {reset,writes}=await import(pathToFileURL(join(dir,'stubs.mjs')).href);
const defaultPayload={email:"member@example.invalid",fullName:"New name",organisationRole:"member",siteRole:"member",siteId:"site"};
const call=(route,body={})=>route(new Request("https://example.invalid/api/team",{method:route===POST?"POST":"PATCH",body:JSON.stringify({...defaultPayload,...body})}));
const count=(table,op)=>writes().filter(x=>x.table===table&&x.op===op).length;
test("reject foreign site on invite before writes",async()=>{reset();assert.equal((await call(POST,{siteId:"foreign"})).status,400);assert.deepEqual(writes(),[]);});
test("reject support-only organisation membership",async()=>{reset({org:{role:"owner",is_staff:false}});assert.equal((await call(POST)).status,403);assert.deepEqual(writes(),[]);});
test("reject owner demotion via invitation by owner",async()=>{reset({org:{role:"owner",is_staff:true}});assert.equal((await call(POST)).status,409);assert.deepEqual(writes(),[]);});
test("reject owner access change by admin",async()=>{reset({actorRole:"admin",org:{role:"owner",is_staff:true}});assert.equal((await call(POST)).status,403);assert.deepEqual(writes(),[]);});
test("reject existing staff role overwrite",async()=>{reset({org:{role:"admin",is_staff:true}});assert.equal((await call(POST)).status,409);assert.deepEqual(writes(),[]);});
test("reject existing site role overwrite",async()=>{reset({site:{role:"chef",is_staff:true}});assert.equal((await call(POST)).status,409);assert.deepEqual(writes(),[]);});
test("identical repeat invite is idempotent",async()=>{reset();assert.equal((await call(POST)).status,200);assert.deepEqual(writes(),[]);});
test("add missing site only; existing profile preserved",async()=>{reset({site:null});assert.equal((await call(POST)).status,200);assert.equal(count("organisation_members","insert"),0);assert.equal(count("site_memberships","insert"),1);const p=writes().find(x=>x.table==="profiles");assert.equal(p.options.ignoreDuplicates,true);assert.equal(p.body.full_name,"Existing User");});
test("new memberships are inserts, never overwrites",async()=>{reset({org:null,site:null});assert.equal((await call(POST)).status,200);assert.equal(count("organisation_members","insert"),1);assert.equal(count("site_memberships","insert"),1);assert.equal(count("organisation_members","upsert"),0);});
test("concurrent organisation insert fails closed",async()=>{reset({org:null,site:null,conflictTable:"organisation_members"});assert.equal((await call(POST)).status,409);assert.equal(count("site_memberships","insert"),0);});
test("concurrent site insert fails closed",async()=>{reset({site:null,conflictTable:"site_memberships"});assert.equal((await call(POST)).status,409);assert.equal(count("organisation_members","insert"),0);});
test("reject sole owner demotion via explicit update",async()=>{reset({org:{role:"owner",is_staff:true},owners:1});assert.equal((await call(PATCH,{userId:"target"})).status,400);assert.deepEqual(writes(),[]);});
test("reject foreign site on explicit update",async()=>{reset();assert.equal((await call(PATCH,{userId:"target",siteId:"foreign"})).status,400);assert.deepEqual(writes(),[]);});
test("permit legitimate staff role update",async()=>{reset();assert.equal((await call(PATCH,{userId:"target",organisationRole:"admin"})).status,200);assert.equal(count("organisation_members","update"),1);});

test("stale role cannot grant new site access", async () => {
  reset({staleRole:true});
  assert.equal((await call(PATCH,{userId:"target",organisationRole:"admin"})).status,409);
  assert.equal(writes().length,1);
  assert.ok(writes()[0].filters.some(([name,value])=>name==="role" && value==="member"));
  assert.ok(writes()[0].filters.some(([name,value])=>name==="is_staff" && value===true));
});
