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
Object.assign(process.env, {
  VERCEL_ENV:'preview', STRIPE_TEST_SECRET_KEY:'sk_test_fixture',
  STRIPE_TEST_WEBHOOK_SECRET:secret, STRIPE_TEST_PRICE_STARTER:'price_ok',
  STRIPE_SECRET_KEY:'sk_test_generic', STRIPE_WEBHOOK_SECRET:secret, STRIPE_PRICE_IDS:'price_other'
});
delete process.env.STRIPE_TEST_PRICE_GROUP;
delete process.env.STRIPE_TEST_PRICE_PROFESSIONAL;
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
    maybeSingle(){return {data:state.linked && filters.customer_id==='cus_A'?{organisation_id:'org',revision:3,valid_until:state.previous}:null}},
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

test('signed invoice events reconcile renewal, retry, payment failure and cancellation',async()=>{
  state.linked=true;
  state.conflict=false;
  const invoice={object:'invoice',customer:'cus_A'};
  const reconcile=type=>invoke({type,data:{object:invoice}});
  const start=1900000000;
  const fortnight=start+14*86400;
  const period=fortnight+30*86400;
  const subscription=(status,end)=>({status,trial_end:fortnight,items:{data:[
    {current_period_end:end, price:{id:'price_ok',recurring:{}}}
  ]}});
  const lastExpiry=()=>Date.parse(state.writes.at(-1)[1].valid_until)/1000;
  state.subs=[subscription('trialing',period)];
  assert.equal(await invoke(),204);
  assert.equal(lastExpiry(),fortnight);
  state.subs=[subscription('active',period)];
  for(const event of ['invoice.paid','invoice.paid','invoice.payment_succeeded']){
    assert.equal(await reconcile(event),204);
    assert.equal(lastExpiry(),period);
  }
  state.subs=[subscription('past_due',period)];
  assert.equal(await reconcile('invoice.payment_failed'),204);
  assert.equal(lastExpiry(),0);
  state.subs=[subscription('active',period+30*86400)];
  assert.equal(await reconcile('invoice.paid'),204);
  assert.equal(lastExpiry(),period+30*86400);
  state.subs=[subscription('canceled',period)];
  assert.equal(await reconcile('invoice.paid'),204);
  assert.equal(lastExpiry(),0);
});

test('partial item lists defer reconciliation without changing access',async()=>{
  const n=state.writes.length;
  state.subs=[{status:'active',items:{has_more:true,data:[]}}];
  assert.equal(await invoke(),503);
  assert.equal(state.writes.length,n);
});

test("test webhooks refuse live keys and production refuses test keys",async()=>{
  const env={...process.env};
  try {
    process.env.STRIPE_TEST_SECRET_KEY="sk_live_invalid";
    assert.equal(await invoke(),503);
    process.env.VERCEL_ENV="production";
    process.env.STRIPE_TEST_SECRET_KEY="sk_test_fixture";
    assert.equal(await invoke(),503);
  } finally {
    Object.assign(process.env,env);
  }
});

test('preview must not fall back to generic credentials or prices', async()=>{
  for(const name of ['STRIPE_TEST_SECRET_KEY','STRIPE_TEST_WEBHOOK_SECRET','STRIPE_TEST_PRICE_STARTER']){
    const saved=process.env[name];
    try {
      delete process.env[name];
      assert.equal(await invoke(),503);
    } finally { process.env[name]=saved; }
  }
});
test('duplicate expiry needs no write, unrelated price cannot renew access', async()=>{
  state.conflict=false;
  state.previous=new Date(2000000000000).toISOString();
  state.subs=[{status:'active',items:{data:[{price:{id:'price_ok',recurring:{}},current_period_end:2000000000}]}}];
  const count=state.writes.length;
  assert.equal(await invoke(),204);
  assert.equal(state.writes.length,count);
  state.subs[0].items.data[0].price.id='price_other';
  assert.equal(await invoke(),204);
  assert.equal(Date.parse(state.writes.at(-1)[1].valid_until),0);
  assert.equal(await invoke({context:'other'}),400);
});
