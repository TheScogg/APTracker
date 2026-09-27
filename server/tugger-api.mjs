import { structureErrors, validatePlan } from '../js/tugger/model.mjs';
const reply = (data, status=200) => Response.json(data, {status,headers:{'Cache-Control':'no-store'}});
const fail = (message,status) => Object.assign(new Error(message),{status});
export function requireTuggerAccess(member, edit=false) {
  if(!member || !Number(member.is_active)) throw fail('Plant access denied.',403);
  if(edit && member.role!=='admin') throw fail('Only plant admins can edit or publish tugger routes.',403);
}
async function boundedJson(request) {
  if(Number(request.headers.get('Content-Length'))>750000) throw fail('Plan is too large.',413);
  const reader=request.body?.getReader();if(!reader) throw fail('JSON body required.',400);
  let size=0;const chunks=[];
  while(true) { const {done,value}=await reader.read();if(done) break;size+=value.byteLength;if(size>750000) {await reader.cancel();throw fail('Plan is too large.',413);}chunks.push(value); }
  const bytes=new Uint8Array(size);let i=0;for(const c of chunks){bytes.set(c,i);i+=c.length;}
  try{const body=JSON.parse(new TextDecoder().decode(bytes));if(!body || typeof body!=='object' || Array.isArray(body))throw new Error();return body;}catch{throw fail('Invalid JSON object.',400);}
}
export async function handleTuggerRequest(request, db, user, plantId, resource) {
  try {
    const member=await db.prepare('SELECT role, is_active FROM plant_members WHERE plant_id = ? AND uid = ?').bind(plantId,user.uid).first();
    requireTuggerAccess(member,resource==='draft' || resource==='publish');
    if(resource==='published' && request.method==='GET') {
      const row=await db.prepare('SELECT revision, plan_json, published_at FROM tugger_revisions WHERE plant_id = ? ORDER BY revision DESC LIMIT 1').bind(plantId).first();
      return reply({published:row?{revision:row.revision,plan:JSON.parse(row.plan_json),publishedAt:row.published_at}:null,canEdit:member.role==='admin'});
    }
    if(resource==='draft' && request.method==='GET') {
      const row=await db.prepare('SELECT version, plan_json FROM tugger_drafts WHERE plant_id = ?').bind(plantId).first();
      return reply({version:row?.version || 0,plan:row?JSON.parse(row.plan_json):null});
    }
    if(resource==='draft' && request.method==='PUT') {
      const body=await boundedJson(request);
      let errors;try {errors=structureErrors(body.plan);}catch {errors=['Malformed map.'];}
      if(errors.length || !Number.isInteger(body.version) || body.version<0) return reply({error:errors[0] || 'Invalid draft version.'},400);
      const result=await db.prepare(`INSERT INTO tugger_drafts (plant_id,version,plan_json,updated_by_uid,updated_at)
        SELECT ?,1,?,?,? WHERE ? = 0 OR EXISTS (SELECT 1 FROM tugger_drafts WHERE plant_id = ?)
        ON CONFLICT(plant_id) DO UPDATE SET version=tugger_drafts.version+1,plan_json=excluded.plan_json,updated_by_uid=excluded.updated_by_uid,updated_at=excluded.updated_at WHERE tugger_drafts.version = ?
        RETURNING version`).bind(plantId,JSON.stringify(body.plan),user.uid,new Date().toISOString(),body.version,plantId,body.version).first();
      if(!result) return reply({error:'Another admin saved this map. Export your changes, then reload before saving.'},409);
      return reply({version:result.version});
    }
    if(resource==='publish' && request.method==='POST') {
      const body=await boundedJson(request);
      const draft=await db.prepare('SELECT version,plan_json FROM tugger_drafts WHERE plant_id = ?').bind(plantId).first();
      if(!draft || draft.version!==body.version) return reply({error:'The draft changed. Save and review it before publishing.'},409);
      const plan=JSON.parse(draft.plan_json),problems=validatePlan(plan);
      if(problems.length) return reply({error:'Resolve map and route problems before publishing.',problems},422);
      const publishedAt=new Date().toISOString();
      const result=await db.prepare(`INSERT INTO tugger_revisions (plant_id,revision,plan_json,published_by_uid,published_at)
        SELECT plant_id,version,plan_json,?,? FROM tugger_drafts WHERE plant_id = ? AND version = ?
        ON CONFLICT(plant_id,revision) DO NOTHING RETURNING revision`).bind(user.uid,publishedAt,plantId,body.version).first();
      if(!result) {
        const existing=await db.prepare('SELECT revision,published_at FROM tugger_revisions WHERE plant_id = ? AND revision = ?').bind(plantId,body.version).first();
        if(!existing) return reply({error:'The draft changed during publication. Review the latest draft.'},409);
        return reply({revision:existing.revision,publishedAt:existing.published_at});
      }
      return reply({revision:result.revision,publishedAt});
    }
    if(resource==='events' && request.method==='POST') {
      const b=await boundedJson(request),id=v=>typeof v==='string' && /^[a-zA-Z0-9_-]{1,100}$/.test(v);
      if(!id(b.id)||!id(b.runId)||!id(b.routeId)||!['start','complete','undo','obstruction','finish'].includes(b.type)||!Number.isInteger(b.revision)||typeof b.note!=='string'||b.note.length>1000) return reply({error:'Invalid run event.'},400);
      const rev=await db.prepare('SELECT plan_json FROM tugger_revisions WHERE plant_id = ? AND revision = ?').bind(plantId,b.revision).first();
      const route=rev && JSON.parse(rev.plan_json).routes.find(r=>r.id===b.routeId);
      if(!route || (['complete','undo','obstruction'].includes(b.type) && !route.stops.some(s=>s.id===b.stopId))) return reply({error:'Route or stop is not part of this published revision.'},400);
      await db.prepare(`INSERT INTO tugger_run_events (plant_id,uid,event_id,run_id,revision,route_id,stop_id,event_type,note,received_at)
        VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(plant_id,uid,event_id) DO NOTHING`).bind(plantId,user.uid,b.id,b.runId,b.revision,b.routeId,b.stopId || null,b.type,b.note,new Date().toISOString()).run();
      return reply({accepted:b.id});
    }
    return reply({error:'Method not allowed.'},405);
  } catch(error) {
    if(!error.status) console.error('Tugger API failed',error.message);
    return reply({error:error.status?error.message:'Tugger storage is unavailable. Check the database migration and retry.'},error.status || 503);
  }
}
