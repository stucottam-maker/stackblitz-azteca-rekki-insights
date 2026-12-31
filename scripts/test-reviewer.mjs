// Test the actual reviewer checks using synthetic rows. No Auth or billing writes.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';

const dir=mkdtempSync(join(tmpdir(),'reviewer-'));
after(()=>rmSync(dir,{recursive:true,force:true}));
const source=readFileSync('app/api/admin/demo-login/route.ts','utf8');
const route=source.slice(0,source.indexOf('export async function POST'))
  .replace('from "next/server"','from "./fixture.mjs"')
  .replace('from "../../../lib/serverAuth"','from "./fixture.mjs"')
  .replace(/async function verifyPlatformOwner[\s\S]*?async function existingDemoAccount/, 'async function verifyPlatformOwner(){return true;}\nasync function existingDemoAccount')
  .replace(/const DEMO_EMAIL = .*?;/,'const DEMO_EMAIL = "demo@example.invalid";')
  .replace(/const DEMO_ORG = .*?;/,'const DEMO_ORG = "demo";')
  .replace(/const DEMO_SITE = .*?;/,'const DEMO_SITE = "site";');
writeFileSync(join(dir,'route.mts'),route);
writeFileSync(join(dir,'fixture.mjs'),`
export const NextResponse={json:(body,opts)=>Response.json(body,opts)};
export const state={};
export function requireSubscription(org){if(org!=='demo'||!state.paid)throw Error('expired')}
export const serviceSupabase={
 auth:{admin:{listUsers:async({page})=>({data:{users:page===1?Array(100).fill({}):[state.account],nextPage:page===1?2:null}})}},
 from(table){
   return {select(){return this},eq(){return this},
     limit(){return {data:state[table]}},
     maybeSingle(){return {data:{name:'Demo Kitchen'}}}
   };
 }
};
`);
const {GET}=await import(pathToFileURL(join(dir,'route.mts')));
const {state}=await import(pathToFileURL(join(dir,'fixture.mjs')));
const request=new Request('https://example.invalid/api/admin/demo-login');
function reset(){
  state.paid=true;
  state.account={id:'reviewer',email:'demo@example.invalid',app_metadata:{kommee_demo:true},email_confirmed_at:'2026-12-01'};
  state.organisation_members=[{organisation_id:'demo',role:'member'}];
  state.site_memberships=[{site_id:'site',role:'member'}];
}
test('reviewer on second page must have isolated, paid demo credentials',async()=>{
  reset();
  const r=await GET(request);
  assert.equal(r.status,200);
  assert.equal((await r.json()).ready,true);
  state.paid=false;
  assert.equal((await GET(request)).status,503);
});
test('a foreign membership, elevated role or missing demo marker blocks readiness',async()=>{
  reset();
  state.organisation_members.push({organisation_id:'real',role:'member'});
  assert.equal((await GET(request)).status,409);
  reset();
  state.site_memberships[0].role='manager';
  assert.equal((await GET(request)).status,409);
  reset();
  state.account.app_metadata={};
  assert.equal((await GET(request)).status,409);
});
