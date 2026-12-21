// Exercise the actual handler and Stripe signature verifier with no network or real keys.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const dir = mkdtempSync(join(process.cwd(), '.stripe-test-'));
after(() => rmSync(dir, {recursive:true, force:true}));
const secret = 'whsec_fixture';
Object.assign(process.env, {VERCEL_ENV:'preview', STRIPE_SECRET_KEY:'sk_test_fixture', STRIPE_WEBHOOK_SECRET:secret, STRIPE_PRICE_IDS:'price_ok'});
const route = readFileSync('app/api/webhooks/stripe/route.ts','utf8')
  .replace('from "stripe"', 'from "./mock.mjs"')
  .replace('from "../../../lib/serverAuth"', 'from "./mock.mjs"')
  .replace('from "../../../lib/subscription"', 'from "../app/lib/subscription.ts"');
writeFileSync(join(dir,'route.mts'),route);
writeFileSync(join(dir,'mock.mjs'),`
import Stripe from 'stripe';
export const state = {writes:[], subs:[], linked:true};
export default function Client(key) {
  return { webhooks:new Stripe(key).webhooks, subscriptions:{list:({customer})=>{
    if(customer!=='cus_A') throw Error('wrong customer');
    return state.subs;
  }}};
}
export const serviceSupabase = {from(table){
  if(table!=='billing_access')throw Error('wrong table');
  const filters={};
  return {
    select(){return this}, eq(k,v){filters[k]=v;return this},
    maybeSingle(){return {data:state.linked && filters.customer_id==='cus_A'?{organisation_id:'org',revision:3}:null}},
    update(value){this.value=value;return this},
    single(){state.writes.push([filters,this.value]);return {data:state.conflict?null:{revision:4}}}
  };
}};
`);
const {POST} = await import(pathToFileURL(join(dir,'route.mts')));
const {state} = await import(pathToFileURL(join(dir,'mock.mjs')));
async function invoke(changes={}, key=secret) {
  const payload=JSON.stringify({livemode:false,type:'customer.subscription.updated',data:{object:{object:'subscription',customer:'cus_A',status:'active'}},...changes});
  const signature=Stripe.webhooks.generateTestHeaderString({payload,secret:key});
  return (await POST(new Request('https://example.invalid/',{method:'POST',body:payload,headers:{'stripe-signature':signature}}))).status;
}
test('invalid signature, wrong mode and unlinked customer never write',async()=>{
  assert.equal(await invoke({},'whsec_wrong'),400);
  assert.equal(await invoke({livemode:true}),400);
  state.linked=false;
  assert.equal(await invoke(),503);
  state.linked=true;
  assert.equal(state.writes.length,0);
});
test('stale events use current Stripe data and guard concurrent updates',async()=>{
  assert.equal(await invoke(),204);
  assert.deepEqual(state.writes.at(-1),[{customer_id:'cus_A',organisation_id:'org',revision:3},{valid_until:new Date(0).toISOString(),revision:4}]);
  state.subs=[{status:'active',items:{data:[{price:{id:'price_ok',recurring:{}},current_period_end:2000000000}]}}];
  assert.equal(await invoke({type:'customer.subscription.deleted'}),204);
  assert.equal(state.writes.at(-1)[1].valid_until,new Date(2000000000000).toISOString());
  state.conflict=true;
  assert.equal(await invoke(),503);
});
