// Candidate telemetry: only a fixed action name, never filters, text, credentials or identity.
export const auditActions=Object.freeze(["navigation","filter_change","settings_open","settings_change","export_request","voice_command","help_open"]);
export async function auditAction(event,transport=globalThis.fetch){
 if(!auditActions.includes(event)||typeof transport!=="function")return false;
 try{const r=await transport("/api/v1/enterprise/audit",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({event}),credentials:"same-origin",cache:"no-store",keepalive:true});return r.ok===true}catch{return false}
}
export async function auditStatus(transport=globalThis.fetch){
 try{const r=await transport("/api/v1/enterprise/audit/status",{cache:"no-store",credentials:"same-origin"});if(!r.ok)return null;const o=await r.json();return typeof o.enabled==="boolean"&&typeof o.healthy==="boolean"&&o.identity==="unverified_local"?o:null}catch{return null}
}
