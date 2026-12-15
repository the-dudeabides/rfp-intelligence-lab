import {check} from './act-06d-preflight.mjs';
const env=process.env;
const audit={};
try{
 const r=await check(env.RFP_COORDINATOR_SECRET,async (url,init)=>{
   const response=await fetch(url,init);
   audit[new URL(url).pathname]=response.status;
   if(url.endsWith('/preflight')){
    const p=await response.clone().json();
    audit.matches=p.stagingWorkbookId===env.GOOGLE_DISCOVERY_STAGING_SPREADSHEET_ID;
    audit.valid=p.headerValid===true;
    audit.one=p.pendingRowCount===1;
   }
   return response;
 });
 audit.step=r.step;
 const oauth=await fetch('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',body:new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,refresh_token:env.RFP_REGISTRY_REFRESH_TOKEN,grant_type:'refresh_token'})});
 const token=await oauth.json();
 if(!oauth.ok||!token.access_token)throw Error();
 audit.sheetsWrite=token.scope?.split(" ").includes("https://www.googleapis.com/auth/spreadsheets");
 const headers={Authorization:"Bearer "+token.access_token};
 for(const [name,id] of Object.entries({operatorProbe:"1vt4_eK4QRj-MgkuRYk7ZZzy7BGDFBwnBi092gmGUMCA",stage:env.GOOGLE_DISCOVERY_STAGING_SPREADSHEET_ID,canonical:env.GOOGLE_SPREADSHEET_ID})){
 const root="https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(id);
 const g=await fetch(root+"?fields=spreadsheetId",{headers,redirect:'error'});
 audit[name]=g.status;
 if(name==="stage"&&g.ok){
 const v=await fetch(root+"/values/"+encodeURIComponent("Discovery staging!A:N")+"?valueRenderOption=UNFORMATTED_VALUE",{headers,redirect:'error'});
 audit.range=v.status;
 if(v.ok){const x=(await v.json()).values;audit.cols=x?.[0]?.length;audit.rows=x?.length;}
 }
 }
 audit.pass=r.ok&&audit.sheetsWrite===true;
}catch{audit.pass=false}
console.log("ACT06D_RESULT",JSON.stringify(audit));
if(!audit.pass)process.exitCode=1;