const fs=require('node:fs');
const net=require('node:net');
const assert=(ok,why)=>{if(!ok)throw Error(why)};
const read=p=>fs.readFileSync(p,'utf8');
function table(name){
 const lines=read('/proc/net/'+name).trim().split('\n');
 assert(lines.length>=1&&/\blocal_address\b/.test(lines[0]),'PROC_HEADER_'+name);
 return lines.slice(1).map(line=>{const r=line.trim().split(/\s+/);assert(r.length>=10&&/^[0-9A-F]+:[0-9A-F]{4}$/.test(r[1])&&/^[0-9A-F]+:[0-9A-F]{4}$/.test(r[2])&&/^[0-9A-F]{2}$/.test(r[3])&&/^\d+$/.test(r[7])&&/^\d+$/.test(r[9]),'PROC_ROW_'+name);return {local:r[1],remote:r[2],state:r[3],uid:Number(r[7]),inode:r[9]}})
}
function check(){
 assert(process.versions.node.split('.')[0]==='24','NODE_VERSION');
 assert(process.getuid()===1000,'RUNNER_UID');
 assert(fs.readlinkSync('/proc/1/exe')==='/run/vercel/share/sandbox-init','INIT_IDENTITY');
 assert(fs.readlinkSync('/proc/1/ns/net')===fs.readlinkSync('/proc/self/ns/net'),'NET_NAMESPACE');
 const pids=fs.readdirSync('/proc').filter(x=>/^\d+$/.test(x)).map(Number);
 assert(pids.includes(1)&&pids.includes(process.pid)&&pids.every(p=>p===1||p===process.pid),'UNEXPECTED_PROCESS');
 assert(fs.statfsSync('/dev/shm').type===0x01021994,'RAM_NOT_TMPFS');
 const names=Object.keys(process.env).filter(k=>/(TOKEN|SECRET|PASSWORD|API_KEY|CREDENTIAL|SUPABASE|GMAIL|GOOGLE|AWS_|GITHUB_|AUTHORIZATION|PRIVATE_KEY)/i.test(k)&&k!=='AWS_CA_BUNDLE');
 assert(names.length===0,'CREDENTIAL_ENV');
 const tcp=table('tcp'),tcp6=table('tcp6');
 assert(tcp.length===0,'UNKNOWN_IPV4_SOCKET');
 // Observed managed platform root-owned transport; no app process has root UID.
 const listeners=tcp6.filter(r=>r.state==='0A');
 assert(listeners.length===1&&listeners[0].local==='00000000000000000000000000000000:5BA0'&&listeners[0].remote==='00000000000000000000000000000000:0000'&&listeners[0].uid===0,'UNKNOWN_TCP_LISTENER');
 assert(tcp6.every(r=>r.state==='0A'||(r.uid===0&&r.local==='0000000000000000FFFF00000200FEA9:5BA0'&&r.remote.startsWith('0000000000000000FFFF00000100FEA9:')&&['01','06','08','04','05','09','0B'].includes(r.state))),'UNKNOWN_TCP_SOCKET');
 const udp=table('udp'),udp6=table('udp6');
 assert(udp6.length===0&&udp.every(r=>r.uid===0&&r.state==='01'&&r.local.startsWith('0100007F:')&&r.remote.startsWith('0100007F:')&& !r.remote.endsWith(':0000')),'UNKNOWN_UDP_SOCKET');
 assert(table('raw').length===0&&table('raw6').length===0,'RAW_SOCKET');
 const unix=read('/proc/net/unix').trim().split('\n');
 assert(/Flags\s+Type\s+St\s+Inode/.test(unix[0]),'UNIX_HEADER');
 const allowed=new Set(['/run/apm/apm.sock','/run/cell/cell.sock','/run/vercel/share/init.sock']);
 const paths=unix.slice(1).map(x=>x.trim().split(/\s+/)).filter(r=>r[3]==='00010000').map(r=>{assert(r.length===8&&r[4]==='0001'&&r[5]==='01'&&allowed.has(r[7]),'UNKNOWN_UNIX_LISTENER');return r[7]});
 assert(paths.length===3&&new Set(paths).size===3,'PLATFORM_UNIX_DRIFT');
 return {node:process.version,platformTcpListeners:1,applicationListeners:0,otherProcesses:0,tmpfs:true,credentialEnv:false,platformUnixListeners:3};
}
async function run(){
 const before=check();
 if(process.argv.includes('--negative-test')){
  const server=net.createServer();
  await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject));
  let rejected=false;try{check()}catch(e){rejected=e.message==='UNKNOWN_IPV4_SOCKET'}finally{await new Promise(r=>server.close(r))}
  assert(rejected,'NEGATIVE_TEST_FAILED');
  // TIME_WAIT may be present, so run a fresh clean check in a separate invocation.
  console.log(JSON.stringify({negativeTest:'PASS'}));return;
 }
 let dnsDenied=false;
 try{await fetch('https://example.com/',{signal:AbortSignal.timeout(5000),redirect:'error'})}catch(e){dnsDenied=['ENOTFOUND','EAI_AGAIN','EACCES','EPERM','ENETUNREACH','EHOSTUNREACH','ECONNREFUSED','ETIMEDOUT'].includes(e.cause?.code)||e.name==='TimeoutError'}
 assert(dnsDenied,'PUBLIC_DNS_HTTPS_NOT_DENIED');
 const directDenied=await new Promise(resolve=>{
  const s=net.createConnection({host:'1.1.1.1',port:443});
  let settled=false;const finish=x=>{if(settled)return;settled=true;s.destroy();resolve(x)};
  s.once('connect',()=>finish(false));s.once('error',e=>finish(['EACCES','EPERM','ENETUNREACH','EHOSTUNREACH','ECONNREFUSED','ETIMEDOUT'].includes(e.code)));s.setTimeout(3000,()=>finish(true))
 });
 assert(directDenied,'DIRECT_PUBLIC_EGRESS_NOT_DENIED');
 console.log(JSON.stringify({ok:true,...before,egressDenied:true,directEgressDenied:true}));
}
run().catch(e=>{console.log(JSON.stringify({ok:false,reason:e.message}));process.exitCode=1});
