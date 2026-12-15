import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose';

const issuer = 'https://dev-0j2zk68dapgvacli.us.auth0.com/';
const origin = 'https://rfp-intelligence-lab.vercel.app';
const client = 'dj9k3kYbOsvhg0RQi7lXdIljhProaJvj';
const callback = origin + '/api/hub/callback';
const jwks = createRemoteJWKSet(new URL(issuer+'.well-known/jwks.json'));
const encoder = new TextEncoder();
const b64 = (a:Uint8Array) => btoa(String.fromCharCode(...a)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const flowName = '__Host-hph-sso';
export const clearFlow = flowName+'=; Secure; HttpOnly; Path=/; SameSite=Lax; Max-Age=0';
export const ssoHeaders = {'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
function secret(){
  const s=process.env['HPH_AUTH0_CLIENT_SECRET'];
  if(!s || s.length<32) throw Error('Configuration unavailable');
  return s;
}
const signingKey=async()=>new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode('sso-flow:'+secret())));
export async function enter(req:Request){
  if(new URL(req.url).origin!==origin||req.method!=='GET') throw Error('Unexpected origin');
  const state=random(),nonce=random(),verifier=random();
  const proof=b64(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(verifier))));
  const flow=await new SignJWT({state,nonce,verifier}).setProtectedHeader({alg:'HS256'}).setAudience(client).setExpirationTime('5m').sign(await signingKey());
  const url=new URL('authorize',issuer);
  url.search=new URLSearchParams({client_id:client,response_type:'code',redirect_uri:callback,
    scope:'openid email profile',state,nonce,code_challenge:proof,code_challenge_method:'S256',prompt:'none'}).toString();
  return new Response(null,{status:303,headers:{...ssoHeaders,Location:url.href,
    'Set-Cookie':flowName+'='+flow+'; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=300'}});
}
export async function identity(req:Request){
  const url=new URL(req.url);
  if(url.origin+url.pathname!==callback||req.method!=='GET') throw Error('Unexpected callback');
  const cookies=(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(flowName+'='));
  if(cookies.length!==1)throw Error('No transaction');
  const {payload:f}=await jwtVerify(cookies[0]!.slice(flowName.length+1),await signingKey(),{algorithms:['HS256'],audience:client,requiredClaims:['exp']});
  const q=url.searchParams,code=q.get('code');
  if(q.has('error')||!code||q.getAll('code').length!==1||q.getAll('state').length!==1||!f['state']||q.get('state')!==f['state']||typeof f['verifier']!=='string'||typeof f['nonce']!=='string') throw Error('Invalid transaction');
  const result=await fetch(issuer+'oauth/token',{method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),
    headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({
      client_id:client,client_secret:secret(),code,code_verifier:f['verifier'],grant_type:'authorization_code',redirect_uri:callback})});
  if(!result.ok)throw Error('Sign-in failed');
  const {id_token}=await result.json() as {id_token:string};
  const {payload:p}=await jwtVerify(id_token,jwks,{algorithms:['RS256'],audience:client,issuer,maxTokenAge:'5m',requiredClaims:['exp','sub','nonce','iat']});
  if(p.aud!==client||(p['azp']!==undefined&&p['azp']!==client)||!p.sub?.startsWith('google-oauth2|')||p['nonce']!==f['nonce']||p['email_verified']!==true||typeof p['email']!=='string'||!p['email'].trim())throw Error('Identity mismatch');
  return p['email'].trim().toLowerCase();
}
export function denied(){
  return new Response('<h1>Hub sign-in unavailable</h1><p>Sign in to the <a href="https://hph-command-hub.vercel.app/">HPH Command Hub</a> and open the application again, or use <a href="/">direct access</a>.</p>',{status:403,headers:{...ssoHeaders,'Content-Type':'text/html; charset=utf-8','Set-Cookie':clearFlow}});
}
