import { beforeEach, describe, expect, it, vi } from "vitest";
import { act04IsolationViolation, runAct04Acceptance, ACT04_ORIGIN, ACT04_REGISTRY, ACT04_STAGING, ACT04_RUN_ID, ACT04_REQUEST_ID, ACT04_STAGE_ID } from "@/lib/act04-acceptance-coordinator.server";
import { createMemoryWriterAuthorityStore } from "@/lib/writer-authority.server";
import { registryHeaders } from "@/lib/registry-integrity";
import { discoveryStagingQueueHeaders, intakeHeaders, mutationReceiptHeaders } from "@/lib/coordination-contract";
import { intakePayloadDigest } from "@/lib/discovery-intake";
import type { RegistryConfig } from "@/lib/registry-config.server";
import * as sheets from "@/lib/sheets-registry.server";
import { runWriterSafetyPreflight } from "@/lib/writer-safety-preflight.server";
import { transactionalQueueDiscoveryIntake } from "@/lib/discovery-intake-transaction.server";

vi.mock("@/lib/writer-safety-preflight.server", () => ({ runWriterSafetyPreflight: vi.fn() }));
vi.mock("@/lib/discovery-intake-transaction.server", () => ({ transactionalQueueDiscoveryIntake: vi.fn() }));
vi.mock("@/lib/sheets-registry.server", () => ({
  machineAccessToken: vi.fn(), readRange: vi.fn(), readRangeForSpreadsheet: vi.fn(),
  readRegistrySnapshot: vi.fn(), updateIntakeStatusRow: vi.fn(), updateRangeForSpreadsheet: vi.fn(),
  applyAppends: vi.fn(), appendMutationReceipt: vi.fn(),
}));
const config: RegistryConfig = {
  origin: ACT04_ORIGIN, clientId: "test", secret: "test", sheet: ACT04_REGISTRY,
  redirect: ACT04_ORIGIN + "/api/auth/google/callback", allowed: [], digestRecipients: [],
  writeEnabled: false, writerMode: "paused", intakeSecret: "intake", coordinatorSecret: "coordinator",
  machineRefreshToken: "fixture", digestDeliveryEnabled: false, digestFromEmail: "", digestTestRecipient: "",
  digestTestSendAuthorized: false, digestTestGmailAuthorized: false, discoveryStagingSheet: ACT04_STAGING,
};
const env = { RFP_ACT04_ACCEPTANCE_COORDINATOR_ENABLED: "true", RFP_ACCEPTANCE_MODE: "true", RFP_WRITER_AUTHORITY_MODE: "supabase",
  RFP_SUPABASE_URL: "https://pcccjzfiidkulktblqmr.supabase.co", RFP_SUPABASE_SERVICE_ROLE_KEY: "test",
  RFP_ENABLE_WRITEBACK: "false", RFP_DIGEST_DELIVERY_ENABLED: "false", RFP_DIGEST_TEST_GMAIL_LIVE: "false",
  RFP_DISCOVERY_STAGING_DRAIN_ENABLED: "false" };
const bundle = { row: [ACT04_RUN_ID,"2026-12-14","ACT-03 scheduler synthetic",0,"Acceptance-only synthetic fixture"] };
const fixture = { schemaVersion: 1 as const, discoveryRunId: ACT04_RUN_ID, requestId: ACT04_REQUEST_ID, submittedAt: "2026-12-15T04:00:00Z", kind: "zero_run" as const, bundle };
let stage: unknown[][];
let intake: unknown[][];
let receipts: unknown[][];
let snapshot: sheets.RegistrySnapshot;

beforeEach(() => {
  vi.resetAllMocks();
  const authority = createMemoryWriterAuthorityStore();
  vi.mocked(runWriterSafetyPreflight).mockResolvedValue({ ok: true, authority, authorityConfig: { mode:"supabase", supabaseUrl:env.RFP_SUPABASE_URL, supabaseServiceKey:"test" }, authorityMode:"supabase", writerAuthorityProductionReady:true, probeReason:null, administrativePause:false });
  stage = [[...discoveryStagingQueueHeaders], [1,ACT04_STAGE_ID,ACT04_RUN_ID,ACT04_REQUEST_ID,intakePayloadDigest(fixture),fixture.submittedAt,fixture.kind,JSON.stringify(fixture),"Synthetic one-shot scheduled transport","{}",fixture.submittedAt,"PENDING"]];
  intake = [[...intakeHeaders]];
  receipts = [[...mutationReceiptHeaders]];
  snapshot = { opportunities:[[...registryHeaders.opportunities]], qualification:[[...registryHeaders.qualification]], runs:[[...registryHeaders.runs]], sources:[[...registryHeaders.sources]], evidence:[[...registryHeaders.evidence]], activity:[[...registryHeaders.activity]] };
  vi.mocked(sheets.machineAccessToken).mockResolvedValue("token");
  vi.mocked(sheets.readRangeForSpreadsheet).mockImplementation(async()=>structuredClone(stage));
  vi.mocked(sheets.readRange).mockImplementation(async(_c,_t,r)=>structuredClone(r.startsWith("Discovery intake")?intake:receipts));
  vi.mocked(sheets.readRegistrySnapshot).mockImplementation(async()=>structuredClone(snapshot));
  vi.mocked(transactionalQueueDiscoveryIntake).mockImplementation(async(_c,_e,id,payload,_d,meta)=>{
    if(intake.length>1)return {status:"duplicate",queueStatus:"PENDING"};
    intake.push([id,meta.discoveryRunId,meta.requestId,meta.submittedAt,meta.kind,payload,"PENDING","","discovery","",""]);
    return {status:"queued"};
  });
  vi.mocked(sheets.updateRangeForSpreadsheet).mockImplementation(async(_c,_t,_r,v)=>{stage[1]!.splice(11,3,...v[0]!);return true;});
  vi.mocked(sheets.applyAppends).mockImplementation(async(_c,_t,appends)=>{for(const a of appends)snapshot[a.target].push(a.row);return true;});
  vi.mocked(sheets.appendMutationReceipt).mockImplementation(async(_c,_t,row)=>{receipts.push(row);return true;});
  vi.mocked(sheets.updateIntakeStatusRow).mockImplementation(async(_c,_t,_i,p)=>{intake[1]!.splice(6,5,p.status,p.outcome,p.principal,p.processedAt,p.rejectionReason);return true;});
});
describe("ACT-04 fixed acceptance fixture",()=>{
  it("requires exact isolated identities and explicit disabled production flags",()=>{
    expect(act04IsolationViolation(config,env)).toBeNull();
    for (const override of [{RFP_ACT04_ACCEPTANCE_COORDINATOR_ENABLED:"false"},{RFP_ACCEPTANCE_MODE:"false"},{RFP_ENABLE_WRITEBACK:"true"},{RFP_SUPABASE_URL:"https://knlbupzwcehswsuaffpj.supabase.co"},{RFP_DISCOVERY_STAGING_DRAIN_ENABLED:"true"},{RFP_DIGEST_TEST_GMAIL_LIVE:"true"}]) expect(act04IsolationViolation(config,{...env,...override})).not.toBeNull();
    expect(act04IsolationViolation({...config,sheet:"1lhN6x-FkpL-bm21L114rnNSsxLSy3NtB5j7H7GVm1bM"},env)).not.toBeNull();
  });
  it("recovers both checkpoints without duplicate intake, run, or premature receipt",async()=>{
    expect(await runAct04Acceptance(config,env,"after-intake")).toMatchObject({ok:true,intake:"queued",stagingAck:"PENDING"});
    expect(receipts).toHaveLength(1);expect(snapshot.runs).toHaveLength(1);
    expect(await runAct04Acceptance(config,env,"after-commit")).toMatchObject({ok:true,intake:"duplicate",stagingAck:"ACKED",canonical:"committed"});
    expect(receipts).toHaveLength(1);expect(snapshot.runs).toHaveLength(2);
    expect(await runAct04Acceptance(config,env,"complete")).toMatchObject({ok:true,canonical:"committed_replay",receipt:"COMMITTED"});
    expect(await runAct04Acceptance(config,env,"complete")).toMatchObject({ok:true,canonical:"committed_replay",receipt:"COMMITTED"});
    expect(intake).toHaveLength(2);expect(intake[1]![6]).toBe("COMMITTED");
    expect(receipts).toHaveLength(2);expect(snapshot.runs).toHaveLength(2);
    expect(sheets.applyAppends).toHaveBeenCalledTimes(1);
    expect(sheets.appendMutationReceipt).toHaveBeenCalledTimes(1);
  });
  it("quarantines ambiguous mutation and never projects a terminal receipt or retries",async()=>{
    vi.mocked(sheets.applyAppends).mockResolvedValue(false);
    expect(await runAct04Acceptance(config,env,"complete")).toMatchObject({ok:false});
    expect(receipts).toHaveLength(1);
    expect(await runAct04Acceptance(config,env,"complete")).toMatchObject({ok:false});
    expect(sheets.applyAppends).toHaveBeenCalledTimes(1);
  });
  it("rejects conflicting fixture before queuing",async()=>{
    stage[1]![4]="wrong";
    expect(await runAct04Acceptance(config,env,"complete")).toMatchObject({ok:false});
    expect(transactionalQueueDiscoveryIntake).not.toHaveBeenCalled();
  });
});
