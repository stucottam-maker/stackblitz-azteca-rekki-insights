// Exercise the actual legacy-history selector and the actual scoped workspace-state read.
// All workspace identities, stock and invoice responses are synthetic; no network.
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {AZTECA_ORGANISATION_ID} from '../app/lib/workspaceCatalogues.ts';
const dir=mkdtempSync(join(tmpdir(),'kommee-insight-isolation-'));
after(()=>rmSync(dir,{recursive:true,force:true}));
const workspace=readFileSync(new URL('../app/lib/workspaceState.ts',import.meta.url),'utf8')
 .replace('from "./clientWorkspace"','from "./fixture.mjs"')
 .replace('from "./supabase"','from "./fixture.mjs"');
const catalogue=readFileSync(new URL('../app/lib/workspaceCatalogues.ts',import.meta.url),'utf8');
const insights=readFileSync(new URL('../app/lib/insightWorkspaceData.ts',import.meta.url),'utf8')
 .replace('from "../data/stockHistory"','from "./fixture.mjs"')
 .replace('from "./supabase"','from "./fixture.mjs"')
 .replace('from "./workspaceState"','from "./workspace.mts"')
 .replace('from "./workspaceCatalogues"','from "./catalogue.mts"');
writeFileSync(join(dir,'workspace.mts'),workspace);
writeFileSync(join(dir,'catalogue.mts'),catalogue);
writeFileSync(join(dir,'insights.mts'),insights);
writeFileSync(join(dir,'fixture.mjs'),`
export const fixture={identity:null,rows:[],filters:[],resolutions:0};
export async function resolveActiveWorkspace(){fixture.resolutions++;return fixture.identity}
export const historicalStockTakes=[{id:'legacy-fixture',date:'2026-01-01',items:[{name:'synthetic stock',quantity:2,unit:'kg'}]}];
export const supabase={auth:{getSession:async()=>({data:{session:null}})},from(table){
 if(table!=='workspace_state')throw Error('Unexpected table '+table);
 return {select(){return this},eq(k,v){fixture.filters.push([k,v]);return this},in(){return {data:fixture.rows,error:null}}};
}};
`);
const {loadInsightWorkspaceData}=await import(pathToFileURL(join(dir,'insights.mts')));
const {readWorkspaceStatesWithIdentity,readWorkspaceStates}=await import(pathToFileURL(join(dir,'workspace.mts')));
const {fixture}=await import(pathToFileURL(join(dir,'fixture.mjs')));
function set(organisationId,name){
 fixture.identity=organisationId?{organisationId,siteId:'synthetic-site',userId:'synthetic-user'}:null;
 fixture.rows=[{state_key:'organisationSettings',state_value:{name}}];
 fixture.filters=[];fixture.resolutions=0;
}
test('similarly named unrelated restaurant never receives legacy stock history',async()=>{
 set('different-organisation','Azteca copy');
 assert.deepEqual((await loadInsightWorkspaceData()).stockTakes,[]);
 assert.deepEqual(fixture.filters,[['organisation_id','different-organisation'],['site_id','synthetic-site']]);
});
test('correct organisation retains existing history after a name change',async()=>{
 set(AZTECA_ORGANISATION_ID,'Renamed restaurant');
 assert.equal((await loadInsightWorkspaceData()).stockTakes[0].id,'legacy-fixture');
});
test('no workspace identity never returns legacy stock history or queries workspace state',async()=>{
 set(null,'Azteca');
 assert.deepEqual((await loadInsightWorkspaceData()).stockTakes,[]);
 assert.deepEqual(fixture.filters,[]);
});
test('identity and state are derived from a single scoped query; existing read API preserved',async()=>{
 set('synthetic-org','name');
 const {identity,state}=await readWorkspaceStatesWithIdentity(['organisationSettings']);
 assert.equal(identity.organisationId,'synthetic-org');
 assert.equal(fixture.resolutions,1);
 assert.deepEqual(state.get('organisationSettings'),{name:'name'});
 assert.deepEqual(await readWorkspaceStates(['organisationSettings']),state);
});
