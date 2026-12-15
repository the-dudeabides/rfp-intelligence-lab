import { registryIntegrity, registryHeaders } from "./registry-integrity";
import { intakeHeaders, mutationReceiptHeaders, writerCoordinationHeaders, digestLedgerHeaders, discoveryRunManifestHeaders, digestDeliveryPlanHeaders, digestDeliveryQueueHeaders, intakeStatuses } from "./coordination-contract";
import { intakePayloadDigest, newIntakeId, parseDiscoveryIntake, type ParsedIntakeCommand } from "./discovery-intake";
import { planInsert, planRevision, planZeroRun, type Snapshot } from "./ingestion-planner";

export const titles = ["Opportunities","Qualification","Search runs","Sources","Activity","Evidence","Profiles","Dashboard","Discovery intake","Writer coordination","Mutation receipts","Digest ledger","Digest delivery plan","Discovery run manifest","Digest delivery queue"];
export type Book = Record<string,unknown[][]>;
export function requireProof(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new Error("ACT05 "+reason);
}
export const same = (a:unknown,b:unknown) => JSON.stringify(a) === JSON.stringify(b);
const root = (sheet:string) => "https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(sheet);
type Value = { stringValue?: string; boolValue?: boolean; numberValue?: number; formulaValue?: string };
type GridCell = { userEnteredValue?: Value; effectiveValue?: Value };
type Grid = { startRow?: number; startColumn?: number; rowData?: { values?: GridCell[] }[] };
type Tab = { properties: { title: string }; data: Grid[] };

// Compare Dashboard inputs, including the exact formulas. Recalculation and array
// spill cells are derived outputs. Keep every other tab on unformatted values.
function readGrid(tab: Tab): unknown[][] {
  const grid = tab.data[0];
  requireProof(tab.data.length === 1 && grid && !grid.startRow && !grid.startColumn && grid.rowData?.length, "missing or moved grid");
  const dashboard = tab.properties.title === "Dashboard";
  const rows = grid.rowData.map(row => {
    const cells = (row.values ?? []).map(cell => {
      const v = dashboard ? cell.userEnteredValue : cell.effectiveValue;
      if (!v) {
        requireProof(dashboard || !cell.userEnteredValue, "missing effective value");
        return "";
      }
      if (dashboard && typeof v.formulaValue === "string") return { formula: v.formulaValue };
      const value = v.stringValue ?? v.boolValue ?? v.numberValue;
      requireProof(value !== undefined, "unsupported cell or formula error");
      return value;
    });
    while (cells.length && cells.at(-1) === "") cells.pop();
    return cells;
  });
  while (rows.length && !rows.at(-1)!.length) rows.pop();
  requireProof(rows.length, "empty grid");
  return rows;
}

export async function bookRead(sheet:string, token:string, names=titles):Promise<Book> {
  const url = new URL(root(sheet));
  for(const name of names) url.searchParams.append("ranges","'"+name+"'");
  url.searchParams.set("fields","spreadsheetId,sheets(properties(title),data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue))))");
  const res=await fetch(url,{headers:{Authorization:"Bearer "+token},cache:"no-store"});
  requireProof(res.ok,"book unavailable");
  const data=await res.json() as {spreadsheetId:string,sheets:Tab[]};
  requireProof(data.spreadsheetId===sheet && data.sheets.length===names.length,"wrong workbook");
  const book:Book={};
  for(const name of names) {
    const tab=data.sheets.find(t=>t.properties.title===name);
    requireProof(tab,"missing or moved sheet");
    book[name]=readGrid(tab);
  }
  return book;
}
export function snapshotOf(b:Book):Snapshot {
  const snapshot={opportunities:b["Opportunities"]!,qualification:b["Qualification"]!,runs:b["Search runs"]!,sources:b["Sources"]!,activity:b["Activity"]!,evidence:b["Evidence"]!};
  requireProof(!registryIntegrity(snapshot).length,"registry integrity");
  return snapshot;
}
export function decodeIntake(row:unknown[]) {
  const [id,run,request,submittedAt,kind,raw,status]=row;
  requireProof(typeof raw==="string" && typeof submittedAt==="string" && Number.isFinite(Date.parse(submittedAt)) && row.length<=11 && intakeStatuses.some(x=>x===status),"malformed queue");
  const {command,digest}=JSON.parse(raw) as {command:ParsedIntakeCommand,digest:string};
  const parsed=parseDiscoveryIntake({schemaVersion:1,discoveryRunId:run,requestId:request,submittedAt,kind,bundle:kind==="zero_run" && command.kind==="zero_run"?{row:command.row}:("bundle" in command?command.bundle:null)});
  requireProof(parsed.ok && id===newIntakeId(parsed.payload.discoveryRunId,parsed.payload.requestId) &&
    digest===intakePayloadDigest(parsed.payload) && raw===JSON.stringify({command:parsed.command,digest}),"intake binding");
  const cmd=parsed.command;
  requireProof((cmd.kind==="zero_run"?cmd.row:cmd.bundle.run)[0]===run,"run mismatch");
  if(status==="PENDING") requireProof(!row[7] && row[8]==="discovery" && !row[9] && !row[10],"pending fields");
  if(status==="COMMITTED" || status==="PROCESSING") requireProof(row[7]===(status==="COMMITTED"?status:"") && row[8]==="coordinator" && !!row[9],"terminal fields");
  return {command:cmd,digest,...parsed.payload};
}
export function validateBook(b:Book) {
  const headers={"Discovery intake":intakeHeaders,"Mutation receipts":mutationReceiptHeaders,"Writer coordination":writerCoordinationHeaders,"Digest ledger":digestLedgerHeaders,"Discovery run manifest":discoveryRunManifestHeaders,"Digest delivery plan":digestDeliveryPlanHeaders,"Digest delivery queue":digestDeliveryQueueHeaders};
  for(const [t,h] of Object.entries(headers)) requireProof(same(b[t]?.[0],h) && b[t]!.every(r=>r.length<=h.length),"invalid header "+t);
  for(const [t,col] of [["Discovery intake",2],["Mutation receipts",1],["Discovery run manifest",0],["Digest delivery plan",0]] as const){
    const ids=b[t]!.slice(1).map(r=>r[col]);
    requireProof(ids.every(x=>typeof x==="string" && !!x.trim()) && new Set(ids).size===ids.length,"duplicate or missing identity");
  }
  for(const row of b["Discovery intake"]!.slice(1)) decodeIntake(row);
  for(const row of b["Mutation receipts"]!.slice(1)) requireProof(row.length===6 && row[0]==="coordinator" && !!row[2] && !!row[5],"receipt shape");
  return snapshotOf(b);
}
export function planFor(s:Snapshot,c:ParsedIntakeCommand) {
  return c.kind==="insert"?planInsert(s,c.bundle):c.kind==="revision"?planRevision(s,c.bundle):planZeroRun(s,c.row);
}
export function project(b:Book,c:ParsedIntakeCommand) {
  const plan=planFor(snapshotOf(b),c);
  const next=structuredClone(b);
  const data:{range:string,values:unknown[][]}[]=[];
  function put(t:string,i:number,row:unknown[]) {
    data.push({range:"'"+t+"'!A"+(i+1),values:[row]});
    const copy=row.slice();
    while(copy.length && copy.at(-1)==="") copy.pop();
    next[t]![i]=copy;
  }
  if("replacement" in plan && plan.replacement){
    const rep=plan.replacement;
    const i=b["Opportunities"]!.findIndex(r=>r[0]===rep.id);
    requireProof(i>0 && same(b["Opportunities"]![i],rep.expected),"stale revision");
    put("Opportunities",i,rep.row);
  }
  for(const a of plan.appends){
    const t=({opportunities:"Opportunities",qualification:"Qualification",runs:"Search runs",activity:"Activity",evidence:"Evidence"})[a.target];
    put(t,b[t]!.length,a.row);
  }
  snapshotOf(next);
  return {plan,next,data};
}
export async function batchWrite(sheet:string,token:string,data:ReturnType<typeof project>["data"]) {
  requireProof(data.length>0,"empty batch");
  const res=await fetch(root(sheet)+"/values:batchUpdate",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({valueInputOption:"RAW",data})});
  if(!res.ok) return false;
  const result=await res.json() as {spreadsheetId:string,responses:unknown[]};
  return result.spreadsheetId===sheet && result.responses?.length===data.length;
}
export async function seal(key:string, sheet:string, purpose:string, fields:unknown[]) {
  requireProof(key,"signing unavailable");
  const enc=new TextEncoder();
  const k=await crypto.subtle.importKey("raw",enc.encode(key),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig=await crypto.subtle.sign("HMAC",k,enc.encode(JSON.stringify(["rfp-act05",sheet,purpose,fields])));
  return "v1."+Array.from(new Uint8Array(sig),n=>n.toString(16).padStart(2,"0")).join("");
}
export async function receiptValid(key:string,sheet:string,row:unknown[],receipt:unknown[]) {
  const item=decodeIntake(row);
  return receipt.length===6 && receipt[0]==="coordinator" && receipt[1]===item.requestId && receipt[2]===item.digest && receipt[3]==="COMMITTED" && !!receipt[5] &&
    receipt[4]===await seal(key,sheet,"commit",[...row.slice(0,6),receipt[5]]);
}
