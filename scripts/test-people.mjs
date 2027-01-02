import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'kommee-rota-'));
after(()=>rmSync(dir,{recursive:true,force:true}));
const route = readFileSync('app/api/people/route.ts','utf8')
  .replaceAll(/from "(?:@supabase\/supabase-js|\.\.\/\.\.\/lib\/(?:serverAuth|kommeeSupabase))"/g,'from "./mock.mjs"');
writeFileSync(join(dir,'route.mts'),route);
writeFileSync(join(dir,'mock.mjs'),`
export const state={filters:{},organisationId:'org',siteId:'site',user:{id:'self'},role:'member',token:'synthetic'};
export function requireOrganisation(){
  if(state.deny) throw Object.assign(Error(),{status:403});
  return state;
}
export function requireKommeeSupabaseUrl(){return 'https://example.invalid'}
export function createClient(url,key,options){
  state.bearer=options.global.headers.Authorization;
  return {from(table){
    return {
      select(fields){state[table]=fields;return this},
      eq(k,v){if(table==='rota_shifts')state.filters[k]=v;return this},
      update(input){state.input=input;return this},
      maybeSingle(){
        if(table==='rota_shifts')return {data:state.saved,error:state.saveError};
        if(table==='site_memberships')return {data:{is_staff:!state.siteSupport,role:state.siteRole}};
        return {data:{is_staff:!state.support}};
      },
      gt(){return this},lt(){return this},order(){return this},
      limit(){return {data:state.shifts,error:state.error}},
      in(k,ids){state.ids=ids;return {data:[{id:'team',full_name:'Staff'}]}}
    };
  }};
}
`);
const {GET,PATCH}=await import(pathToFileURL(join(dir,'route.mts')));
const {state}=await import(pathToFileURL(join(dir,'mock.mjs')));
const load=()=>GET(new Request('https://example.invalid/api/people?site_id=other'));
test('denied workspace never reads shifts',async()=>{
  state.deny=true;
  assert.equal((await load()).status,403);
  assert.equal(state.bearer,undefined);
  state.deny=false;
});
test('rotas use authenticated RLS and the verified site, with no staff contact details',async()=>{
  state.shifts=[{id:'one',status:'published',user_id:'self'},{id:'two',status:'published',user_id:'team'}];
  const response=await load();
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.deepEqual(state.filters,{organisation_id:'org',site_id:'site',status:'published'});
  assert.equal(state.bearer,'Bearer synthetic');
  assert.equal(state.profiles,'id,full_name');
  assert.doesNotMatch(state.rota_shifts,/notes|email/);
  const result=await response.json();
  assert.equal(result.canManage,false);
  assert.deepEqual(result.shifts,[{id:'one',status:'published',name:'You'},{id:'two',status:'published',name:'Staff'}]);
});
test('failed shift query cannot masquerade as empty week',async()=>{
  state.error=true;
  assert.equal((await load()).status,503);
});

test('support-only users cannot read a rota',async()=>{
  state.support=true;
  state.error=false;
  assert.equal((await load()).status,403);
});

test('site support access cannot read published shifts',async()=>{
  Object.assign(state,{support:false,siteSupport:true,error:false});
  assert.equal((await load()).status,403);
  state.siteSupport=false;
});
test('draft names are excluded before profile lookup for ordinary staff',async()=>{
  state.shifts=[{id:'draft',user_id:'private',status:'draft'},{id:'one',user_id:'self',status:'published'}];
  const staff=await (await load()).json();
  assert.deepEqual(staff.shifts.map(row=>row.id),['one']);
  assert.deepEqual(state.ids,['self']);
  state.role='owner';
  const owner=await (await load()).json();
  assert.equal(owner.canManage,true);
  assert.equal(owner.shifts.length,2);
});

const draft = {
  id:'10000000-0000-4000-8000-000000000001', organisationId:'org', siteId:'site',
  role_label:'  Grill  ', starts_at:'2027-01-03T20:00:00.000Z', ends_at:'2027-01-04T01:00:00.000Z',
  updated_at:'2027-01-02T12:00:00.000001+00:00', status:'draft'
};
async function save(changes={}) {
  state.input=undefined;
  state.filters={};
  return PATCH(new Request('https://example.invalid/api/people',{
    method:'PATCH',body:JSON.stringify({...draft,...changes})
  }));
}
test('ordinary users and support assignments cannot edit or publish',async()=>{
  Object.assign(state,{role:'member',siteRole:'member',support:false,siteSupport:false});
  assert.equal((await save({status:'published',role:'owner'})).status,403);
  assert.equal(state.input,undefined);
  state.siteRole='manager';
  state.siteSupport=true;
  assert.equal((await save()).status,403);
  assert.equal(state.input,undefined);
  state.siteSupport=false;
});
test('wrong site, foreign tenant, malformed revision and invalid intervals never write',async()=>{
  state.role='admin';
  for (const change of [{siteId:'other'},{organisationId:'other'},{updated_at:null},{id:'x'},
    {status:'deleted'},{role_label:' '},{ends_at:draft.starts_at},{starts_at:'yesterday'}]) {
    assert.equal((await save(change)).status,400);
    assert.equal(state.input,undefined);
  }
});
test('a site manager can edit a draft and publish without changing its staff or site',async()=>{
  Object.assign(state,{role:'member',siteRole:'manager',saved:{id:draft.id}});
  for (const status of ['draft','published']) {
    assert.equal((await save({status,user_id:'foreign',notes:'hidden',site_id:'other'})).status,204);
    assert.deepEqual(state.filters,{id:draft.id,site_id:'site',organisation_id:'org',updated_at:draft.updated_at,status:'draft'});
    assert.deepEqual(state.input,{role_label:'Grill',starts_at:draft.starts_at,ends_at:draft.ends_at,status,updated_at:state.input.updated_at});
    assert.notEqual(state.input.updated_at,draft.updated_at);
  }
});
test('changed or missing shifts require reload and failed writes never report success',async()=>{
  state.saved=null;
  assert.equal((await save()).status,409);
  state.saveError=true;
  assert.equal((await save()).status,503);
  state.saveError=false;
});
