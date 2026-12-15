import {it,expect} from "vitest";
import {spawnSync} from "node:child_process";

it.each(["healthy","skipped","missing","failed","later","duplicate","drift","truncated"])("checks independent worker history for %s",scenario=>{
 const script=`
 import {inspect} from "./tools/act-06i-monitor.mjs";
 const scenario=process.env.SCENARIO,sha="a".repeat(40);
 const r={run_number:1,id:1,event:"workflow_run",actor:{id:121118587},head_branch:"main",head_sha:scenario==="drift"?"b".repeat(40):sha,
  run_attempt:1,conclusion:scenario==="failed"?"failure":"success",created_at:"2026-12-15T12:25Z"};
 const runs=scenario==="missing"?[]:[r];
 if(["later","duplicate"].includes(scenario))runs.push({...r,id:2,run_number:2});
 const get=async path=>path.startsWith("workflows/")?{total_count:scenario==="truncated"?101:runs.length,workflow_runs:runs}:
 {jobs:[{name:"dispatch",conclusion:"success",steps:[{name:"Verified daily closeout",
   conclusion:scenario==="skipped"||scenario==="later"&&path==="runs/2/jobs"?"skipped":"success"}]}]};
 console.log(await inspect(get,sha,Date.parse("2026-12-15T15:17Z")));`;
 const r=spawnSync(process.execPath,["--input-type=module"],{input:script,encoding:"utf8",env:{SCENARIO:scenario}});
 expect(r.status).toBe(scenario==="truncated"?1:0);
 expect(r.stdout.trim()==="healthy").toBe(scenario==="healthy");
});
