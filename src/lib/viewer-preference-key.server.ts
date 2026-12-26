// Server-only, purpose-separated, opaque account namespace for browser preferences.
// This is not an authentication credential or an authorization boundary.
export async function viewerPreferenceKey(email:string,secret:string):Promise<string>{
 const encoder=new TextEncoder();
 const derived=await crypto.subtle.digest("SHA-256",encoder.encode("rfp-filter-presets-v1:"+secret));
 const key=await crypto.subtle.importKey("raw",derived,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const signature=await crypto.subtle.sign("HMAC",key,encoder.encode(email.trim().toLowerCase()));
 return Array.from(new Uint8Array(signature),n=>n.toString(16).padStart(2,"0")).join("");
}
