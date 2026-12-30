// Real send route with mocked authenticated tenant and email provider; no network.
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const dir=mkdtempSync(join(tmpdir(),'kommee-po-'));
after(()=>rmSync(dir,{recursive:true,force:true}));
const source=readFileSync(new URL('../app/api/orders/send/route.ts',import.meta.url),'utf8');
for(const imp of ['from "next/server"','from "resend"','from "../../../lib/serverAuth"'])assert.ok(source.includes(imp));
writeFileSync(join(dir,'route.mts'),source.replaceAll('from "next/server"','from "./mock.mjs"').replaceAll('from "resend"','from "./mock.mjs"').replaceAll('from "../../../lib/serverAuth"','from "./mock.mjs"'));
writeFileSync(join(dir,'mock.mjs'),`
export const NextResponse={json:(body,init)=>Response.json(body,init)};
let state, sends, updates, accepted;
export function reset(config={}){state={role:'owner',siteRole:'manager',user:{id:'user',email:'owner@example.invalid'},org:'org',site:'site',supplier:{id:'supplier',name:'Test Foods',email:'sales@example.invalid'},...config};sends=[];updates=[];accepted=new Map();}
export function events(){return {sends,updates};}
export async function requireOrganisation(){if(state.authError)throw Object.assign(new Error('Unauthorized'),{status:401});return {organisationId:state.org,siteId:state.site,user:state.user,role:state.role};}
export function authErrorResponse(e){return {status:e.status??500,message:e.message};}
export const serviceSupabase={from: t=>new Query(t)};
class Query{constructor(t){this.t=t;this.filters=[];}select(){return this;}eq(k,v){this.filters.push([k,v]);return this;}ilike(k,v){return this.eq(k,v);}is(k,v){return this.eq(k,v);}update(body){this.body=body;return this;}async maybeSingle(){if(this.body){updates.push({table:this.t,body:this.body,filters:this.filters});if(state.updateThrows)throw Error('mock update exception');return {data:state.updateError||state.addressConflict?null:{id:state.supplier.id},error:state.updateError?{message:'mock update error'}:null};}return this.t==='organisations'?{data:{name:'Test Kitchen'},error:null}:{data:state.siteRole?{role:state.siteRole}:null,error:null};}async limit(){return {data:state.supplier?[state.supplier]:[],error:null};}then(ok,err){if(this.body)updates.push({table:this.t,body:this.body,filters:this.filters});return Promise.resolve({error:null}).then(ok,err);}}
export class Resend{constructor(){this.emails={send:async(payload,opts)=>{sends.push({payload,opts});if(state.providerError)return {error:{message:'provider rejected'},data:null};if(state.noId)return {error:null,data:{}};const k=opts?.idempotencyKey;if(k&&accepted.has(k))return {data:{id:accepted.get(k)},error:null};const id='msg-'+sends.length;if(k)accepted.set(k,id);return {data:{id},error:null};}};}}
`);
process.env.RESEND_API_KEY='mock-only';
const {POST}=await import(pathToFileURL(join(dir,'route.mts')).href);
const {reset,events}=await import(pathToFileURL(join(dir,'mock.mjs')).href);
const order={id:'PO-123',supplier:'Test Foods',createdAt:'2026-12-19T09:00:00Z',status:'Draft',estimatedTotal:12,lines:[{id:'line',supplier:'Test Foods',supplierProduct:'Test item',ingredient:'Test',orderQty:3,orderUnit:'kg',unitPrice:4}]};
const invoke=(changes={})=>POST(new Request('https://example.invalid/api/orders/send',{method:'POST',body:JSON.stringify({order,settings:{attachPurchaseOrder:false},...changes})}));
const noSend=()=>{assert.equal(events().sends.length,0);assert.equal(events().updates.length,0);};
test('unauthenticated blocked',async()=>{reset({authError:true});assert.equal((await invoke()).status,401);noSend();});
test('ordinary member cannot email a supplier',async()=>{reset({role:'member',siteRole:'member'});assert.equal((await invoke()).status,403);noSend();});
test('unassigned member blocked',async()=>{reset({role:'member',siteRole:null});assert.equal((await invoke()).status,403);noSend();});
test('chef cannot override confirmed supplier recipient',async()=>{reset({role:'member',siteRole:'chef'});assert.equal((await invoke({supplierEmail:'other@example.invalid'})).status,403);noSend();});
test('chef uses registered supplier and cannot add arbitrary CC',async()=>{reset({role:'member',siteRole:'chef'});assert.equal((await invoke({settings:{internalOrderEmails:['other@example.invalid'],attachPurchaseOrder:false}})).status,200);assert.deepEqual(events().sends[0].payload.to,['sales@example.invalid']);assert.equal(events().sends[0].payload.cc,undefined);});
test('unauthorised test send blocked',async()=>{reset();assert.equal((await invoke({testMode:true})).status,403);noSend();});
test('invalid negative quantity rejected before send',async()=>{reset();assert.equal((await invoke({order:{...order,lines:[{...order.lines[0],orderQty:-1}]}})).status,400);noSend();});
test('mixed supplier order rejected',async()=>{reset();assert.equal((await invoke({order:{...order,lines:[{...order.lines[0],supplier:'Other Foods'}]}})).status,400);noSend();});
test('tampered estimated total rejected',async()=>{reset();assert.equal((await invoke({order:{...order,estimatedTotal:100}})).status,400);noSend();});
test('provider rejection is not reported as sent',async()=>{reset({providerError:true});const r=await invoke();assert.equal(r.status,503);assert.equal((await r.json()).sent,undefined);});
test('provider without message ID is not reported as sent',async()=>{reset({noId:true});const r=await invoke();assert.equal(r.status,503);assert.equal((await r.json()).sent,undefined);});
test('valid accepted response carries provider ID',async()=>{reset();const r=await invoke();assert.equal(r.status,200);assert.equal((await r.json()).messageId,'msg-1');});
test('identical retry uses identical tenant/site/order idempotency key',async()=>{reset();const a=await (await invoke()).json();const b=await (await invoke()).json();assert.equal(a.messageId,b.messageId);const [first,second]=events().sends;assert.ok(first.opts.idempotencyKey);assert.equal(first.opts.idempotencyKey,second.opts.idempotencyKey);});

test('long purchase-order attachment carries every line and the total across pages',async()=>{
  reset();
  const lines=Array.from({length:120},(_,i)=>({...order.lines[0],id:`line-${i}`,supplierProduct:`Product-${String(i).padStart(3,'0')}`}));
  const r=await invoke({order:{...order,lines,estimatedTotal:120*12},settings:{attachPurchaseOrder:true}});
  assert.equal(r.status,200);
  const attachment=events().sends[0].payload.attachments[0];
  const pdf=attachment.content.toString('utf8');
  for(const line of lines)assert.ok(pdf.includes(line.supplierProduct),`Missing ${line.supplierProduct} from PDF`);
  assert.ok(pdf.includes('Estimated total:'),'Missing order total');
  assert.ok(pdf.includes('/Count 3'),'Expected three PDF pages');
  assert.equal((pdf.match(/\/Type \/Page\b/g)||[]).length,3);
});

test('rejected provider attempt does not change the saved supplier address',async()=>{
  reset({providerError:true});
  const r=await invoke({supplierEmail:'new-orders@example.invalid'});
  assert.equal(r.status,503);
  assert.equal(events().updates.length,0);
});

test('accepted order saves a changed manager-confirmed supplier address',async()=>{
  reset({role:'member',siteRole:'manager'});
  const r=await invoke({supplierEmail:'new-orders@example.invalid'});
  assert.equal(r.status,200);
  assert.equal(events().updates.length,1);
  assert.equal(events().updates[0].body.email,'new-orders@example.invalid');
  assert.deepEqual(events().updates[0].filters,[['id','supplier'],['organisation_id','org'],['email','sales@example.invalid']]);
  assert.equal((await r.json()).supplierEmailSaved,true);
});

for(const scenario of ['updateError','addressConflict','updateThrows']){
  test(`provider acceptance is preserved when supplier profile save fails: ${scenario}`,async()=>{
    reset({[scenario]:true});
    const r=await invoke({supplierEmail:'new-orders@example.invalid'});
    assert.equal(r.status,200);
    const body=await r.json();
    assert.equal(body.sent,true);
    assert.equal(body.messageId,'msg-1');
    assert.equal(body.supplierEmailSaved,false);
    assert.equal(events().sends.length,1);
  });
}

test('first confirmed supplier address uses a null-safe compare and set',async()=>{
  reset({supplier:{id:'supplier',name:'Test Foods',email:null}});
  const r=await invoke({supplierEmail:'new-orders@example.invalid'});
  assert.equal(r.status,200);
  assert.equal((await r.json()).supplierEmailSaved,true);
  assert.deepEqual(events().updates[0].filters,[['id','supplier'],['organisation_id','org'],['email',null]]);
});

test('short purchase-order attachment stays single-page',async()=>{
  reset();
  const r=await invoke({settings:{attachPurchaseOrder:true}});
  assert.equal(r.status,200);
  const pdf=events().sends[0].payload.attachments[0].content.toString('utf8');
  assert.ok(pdf.includes('/Count 1'));
  assert.ok(pdf.includes('Test item'));
  assert.ok(pdf.includes('Estimated total:'));
});
