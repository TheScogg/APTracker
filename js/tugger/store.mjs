import { createApiSessionClient } from '../auth-session-client.js';
import { blankPlan, normalizePlan, clone, uid } from './model.mjs';
export const readLocal = key => {try{return JSON.parse(localStorage.getItem(key));}catch{return null;}};
export const writeLocal = (key,value) => localStorage.setItem(key,JSON.stringify(value));
const session=createApiSessionClient();
export async function request(path,method='GET',body) {
  const token=await session.getAccessToken();
  const response=await fetch(path,{method,headers:{Authorization:`Bearer ${token}`,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  let data;try{data=await response.json();}catch{throw new Error('The route service is unavailable. Your local draft is preserved.');}
  if(!response.ok) throw Object.assign(new Error(data.error || 'Request failed.'),{status:response.status});
  return data;
}
export async function loadContext({editor=false}={}) {
  const params=new URLSearchParams(location.search);
  if(params.get('demo')==='1') return {demo:true,uid:'example',plantId:'example',plantName:'Press shop · Example',canEdit:true,plants:[{plantId:'example',plantName:'Press shop · Example',role:'admin'}]};
  const stored=readLocal('ap_api_session_v1');let sub='';
  try{sub=JSON.parse(atob(stored.token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).sub;}catch{}
  if(!sub) throw new Error('Sign in to AP Tracker to open your plant routes.');
  let me;
  try {me=await request('/api/me');writeLocal(`tugger-context:${sub}`,me);} catch(e) {
    if(navigator.onLine!==false || e.status===401 || e.status===403) throw e;
    me=readLocal(`tugger-context:${sub}`);if(!me) throw e;
  }
  const plants=(me.plants || []).filter(p=>!editor || p.role==='admin');
  const last=localStorage.getItem('apTrackerLastPlant');
  const plantId=params.get('plant') || (plants.some(p=>p.plantId===last)?last:null) || plants[0]?.plantId;
  const plant=plants.find(p=>p.plantId===plantId && p.isActive!==false);
  if(!plant) throw new Error('This account does not have access to the selected plant. Open AP Tracker to choose a plant.');
  return {uid:me.user.uid,plantId,plantName:plant.plantName,canEdit:plant.role==='admin',plants};
}
export class PlanStore {
  constructor(context,status=()=>{}) { this.context=context;this.status=status;this.key=`tugger:${context.uid}:${context.plantId}`;this.version=0;this.dirty=false;this.busy=null;this.conflict=false;this.generation=0; }
  url(resource) {return `/api/plants/${encodeURIComponent(this.context.plantId)}/tugger/${resource}`;}
  async example() {return normalizePlan(await (await fetch('./js/tugger/example-plan.json')).json());}
  normalizeDraft(value) { return normalizePlan(value, {repairSegments:true}); }
  async loadDraft() {
    const local=readLocal(`${this.key}:draft`);
    if(this.context.demo) {this.version=local?.version||0;this.plan=local?.plan?this.normalizeDraft(local.plan):await this.example();this.status(this.plan.repairWarnings?.length?`Example opened with ${this.plan.repairWarnings.length} repair note${this.plan.repairWarnings.length===1?'':'s'}`:'Example · saved on this device');return this.plan;}
    try {
      const remote=await request(this.url('draft'));this.version=remote.version;
      if(local?.dirty && local.version!==remote.version) {this.conflict=true;this.version=local.version;this.plan=this.normalizeDraft(local.plan);this.status(this.plan.repairWarnings?.length?'Save conflict · repair notes available':'Save conflict · export changes, then reload');}
      else if(local?.dirty) {this.plan=this.normalizeDraft(local.plan);this.dirty=true;this.status(this.plan.repairWarnings?.length?'Recovered local changes · repair notes available':'Recovered local changes · Save to sync');}
      else {this.plan=remote.plan?this.normalizeDraft(remote.plan):blankPlan(this.context.plantName);this.status(this.plan.repairWarnings?.length?`Draft opened with ${this.plan.repairWarnings.length} repair note${this.plan.repairWarnings.length===1?'':'s'}`:(remote.version?'Draft synced':'New plant map'));}
    }catch(e) {if(!local?.plan || e.status===401 || e.status===403) throw e;this.plan=this.normalizeDraft(local.plan);this.version=local.version;this.dirty=local.dirty;this.status(this.plan.repairWarnings?.length?'Local draft · repair notes available':'Local draft · '+e.message);}
    return this.plan;
  }
  changed(plan) {
    this.plan=clone(plan);this.generation++;this.dirty=true;
    writeLocal(`${this.key}:draft`,{version:this.version,plan:this.plan,dirty:true});
    this.status(this.context.demo?'Example draft saved on this device':'Saved on device · syncing…');
    clearTimeout(this.timer);this.timer=setTimeout(()=>this.save().catch(e=>this.status(e.message)),700);
  }
  async save() {
    clearTimeout(this.timer);
    if(this.busy) {await this.busy;if(this.dirty) return this.save();return;}
    if(this.conflict) throw new Error('Save conflict: export your changes, then reload the server draft.');
    if(!this.dirty && this.version) return;
    const generation=this.generation,plan=clone(this.plan);
    this.busy=(async()=>{
      if(this.context.demo) this.version++;
      else {this.status('Saving draft…');try {this.version=(await request(this.url('draft'),'PUT',{version:this.version,plan})).version;}catch(e){if(e.status===409)this.conflict=true;throw e;}}
      this.dirty=this.generation!==generation;
      writeLocal(`${this.key}:draft`,{version:this.version,plan:this.plan,dirty:this.dirty});
      this.status(this.context.demo?'Example draft saved on this device':this.dirty?'Saved on device · syncing…':'Draft synced');
    })();
    try{await this.busy;}finally{this.busy=null;}
  }
  async published() {
    if(this.context.demo) return readLocal(`${this.key}:published`) || {revision:0,plan:await this.example(),publishedAt:null,example:true};
    try {
      const data=await request(this.url('published'));writeLocal(`${this.key}:published`,data.published);return data.published;
    }catch(e) {if(e.status===401 || e.status===403) throw e;const cached=readLocal(`${this.key}:published`);if(cached)return {...cached,cached:true};throw e;}
  }
  async publish() {
    await this.save();if(this.dirty) await this.save();
    const result=this.context.demo?{revision:this.version,publishedAt:new Date().toISOString()}:await request(this.url('publish'),'POST',{version:this.version});
    const published={...result,plan:clone(this.plan)};writeLocal(`${this.key}:published`,published);return published;
  }
  async discardLocal() {
    clearTimeout(this.timer);if(this.busy)await this.busy.catch(()=>{});
    const remote=await request(this.url('draft'));this.version=remote.version;this.plan=remote.plan?this.normalizeDraft(remote.plan):blankPlan(this.context.plantName);this.dirty=false;this.conflict=false;
    writeLocal(`${this.key}:draft`,{version:this.version,plan:this.plan,dirty:false});return this.plan;
  }
  driverState() {
    return readLocal(`${this.key}:driver`) || {run:readLocal(`${this.key}:run`),queue:readLocal(`${this.key}:queue`)||[]};
  }
  saveRun(run) {writeLocal(`${this.key}:driver`,{...this.driverState(),run});}
  queue(event,run) {
    const state=this.driverState();
    state.queue.push({id:uid('event'),note:'',...event});
    if(run!==undefined)state.run=run;
    // Run progress and its outgoing event commit together on the device.
    writeLocal(`${this.key}:driver`,state);
  }
  async syncEvents() {
    if(this.syncing) return;this.syncing=true;
    try {
      let state=this.driverState();
      while(state.queue.length) {
        const event=state.queue[0];
        if(!this.context.demo) {const result=await request(this.url('events'),'POST',event);if(result.accepted!==event.id)throw new Error('Server did not acknowledge the queued update. Retry sync.');}
        state=this.driverState();state.queue=state.queue.filter(e=>e.id!==event.id);writeLocal(`${this.key}:driver`,state);
      }
    }finally{this.syncing=false;}
  }
}
export function pageLink(page,context,extras={}) {
  const q=new URLSearchParams(context.demo?{demo:'1'}:{plant:context.plantId});for(const [k,v] of Object.entries(extras))q.set(k,v);
  return `${page}?${q}`;
}
