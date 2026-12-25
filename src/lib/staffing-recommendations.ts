// One read-only projection for every opportunity, including future intake.
// Capability signals are composable workstreams, not mandatory personnel slots.
// Source evidence is recorded scope (or a verified scope detail); no external
// model, invented deliverable, candidate, fee, or registry mutation is needed.
export type StaffingRole = { label: string; duties: string; skill: string };
export type StaffingBudget = { amount: number | null; basis: "reported" | "published" | "range" | "qualified" | "unknown" };
export type StaffingPlan = { roles: StaffingRole[]; cap: number; provisional: boolean; budget: StaffingBudget; eligibilityWarning: boolean };
type Signal = { tag: string; pattern: RegExp; skill: string; group: string; priority: number };
const signal = (tag:string,pattern:RegExp,skill:string,group:string,priority=5):Signal=>({tag,pattern,skill,group,priority});
const signals:Signal[]=[
 signal("Salesforce CRM",/\bsalesforce\b/i,"technology consulting","crm",11),
 signal("HubSpot CRM",/\bhubspot\b/i,"technology consulting","crm",11),
 signal("Workday",/\bworkday\b/i,"technology consulting","enterprise",11),
 signal("SharePoint & document management",/\bsharepoint\b|document management/i,"technology consulting","knowledge",11),
 signal("Data governance & catalog",/data governance|data catalog|data stewardship|classification, stewardship/i,"technology consulting","data-governance",11),
 signal("Data architecture & integration",/data architecture|systems? integration|data migration|data infrastructure|\bCRM\b|system inventory/i,"technology consulting","data-platform",9),
 signal("AI governance & adoption",/responsible AI|AI governance|AI maturity|AI readiness|AI assessment|AI strategy|AI use cases|AI data operations|artificial intelligence/i,"artificial intelligence","ai",10),
 signal("AI-enabled product delivery",/AI[- ]enabled (?:[\w-]+ ){0,3}(?:platform|navigator|tool|product)|AI-assisted workflows|AI workforce navigator|AI independence|AI for independence|AI tools|\bCopilot\b/i,"artificial intelligence","ai",10),
 signal("AI advisory",/\bAI\b|machine learning/i,"artificial intelligence","ai",3),
 signal("Website design & delivery",/\bwebsite\b|web redesign|web development|digital ecosystem|\bintranet\b|\bCMS\b/i,"web development","web",10),
 signal("Product discovery & architecture",/technical discovery|feasibility and MVP|\bMVP\b|platform transformation|technical scope|IT architecture|technology assessment|IT assessment|strategic technology roadmap/i,"technology consulting","technical",10),
 signal("Digital platform engineering",/platform|data tool prototype|information and knowledge portal|information management system|dashboards|software development|engineering/i,"technology consulting","technical",6),
 signal("Monitoring, evaluation & learning",/monitoring[, ]+evaluation|\bMEL\b|evaluation|performance measurement|outcomes? measurement|impact assessment|\bKPIs?\b|indicators/i,"evaluation","evaluation",10),
 signal("Needs & capacity assessment",/needs assessment|capacity assessment|maturity assessment|organizational capacity|constituent needs/i,"evaluation","assessment",9),
 signal("Market & labor research",/market analysis|labou?r market|competitiveness|economic analysis|market research/i,"evaluation","research",10),
 signal("Narrative case study research",/narrative case studies/i,"evaluation","research",10),
 signal("Research & evidence",/\bresearch\b|data and evidence|data gathering|case studies|evidence-based|analytics|data analysis/i,"evaluation","research",5),
 signal("Communications & messaging",/messaging framework|audience-specific messaging|communications|digital media|\bPR\b|campaigns|narrative|social media/i,"marketing communications","communications",10),
 signal("Brand & marketing strategy",/\bbrand(?:ing)?\b|rebranding|marketing|audience-specific/i,"marketing communications","communications",9),
 signal("Content & learning resources",/educational resource|digital content|content development|content production|narrative case studies/i,"marketing communications","content",9),
 signal("Fundraising & donor development",/fundrais|grant writing|grant proposals|grant strategy|donor development|resource development (?:and grant|contractor)|direct solicitation/i,"fundraising","fundraising",10),
 signal("Stakeholder engagement & facilitation",/stakeholder (?:input|engagement|workshops|consultation|perspectives)|engage (?:city|elected|stakeholders|leadership)|community engagement|public engagement|facilitat|interviews|board[- ]directed|listening sessions/i,"facilitation","engagement",8),
 signal("Training & capacity building",/\btraining\b|coaching|curriculum|capacity[- ]building|accessible lessons|learning\/events|learning needs/i,"organizational development","learning",8),
 signal("Competency development & succession",/competency development|succession framework|succession planning|mediator pathways/i,"organizational development","governance",10),
 signal("Governance & operating model",/distributed network|multilevel governance|organizational governance|operating model|organizational renewal|governance framework|stewardship/i,"organizational development","governance",8),
 signal("Procurement transformation",/procurement transformation|procurement optimization|procurement (?:consulting|advisory)|spend analytics/i,"technology consulting","procurement",10),
 signal("Strategic & operational planning",/strategic (?:and operational |and business )?planning|strategic plan|organizational strateg|operational planning|strategic agenda|business plan|strategy development|strategic priorities|goal-setting|national plan|health prevention.*action plan/i,"strategic planning","strategy",9),
 signal("Financial sustainability & modeling",/financial sustainability|funding scenarios|cost modeling|financing|nonprofit sustainability/i,"finance","finance",8),
 signal("Implementation planning",/implementation (?:plan|roadmap|recommendations)|action plan|implementation support|implementation and financing|phased roadmap/i,"strategic planning","implementation",4),
 signal("Strategic advisory",/\bstrategy\b|\broadmap\b|\badvisory\b|\bplanning\b/i,"strategic planning","strategy",2),
];
const clean=(value:string)=>value.replace(/\s+/g," ").trim();
const clip=(value:string,limit:number)=>{if(value.length<=limit)return value;const cut=value.slice(0,limit-1);const pos=cut.lastIndexOf(" ");return (pos>limit*.7?cut.slice(0,pos):cut)+"…";};
const capital=(value:string)=>value.charAt(0).toUpperCase()+value.slice(1);
const titleCase=(value:string)=>capital(value.replace(/^(?:RFP|RFQ|ITN)\s*[-–:·]?\s*/i,""));
function sourceFragments(scope:string):string[]{
 return scope.split(/[;\n]+|(?<=[.!?])\s+/).map(clean).map(s=>s.replace(/\s*\(RFP\)\.?$/i,"")).filter(Boolean);
}
function matchedEvidence(fragments:string[],pattern:RegExp):string {
 const found=fragments.filter(s=>pattern.test(s)).sort((a,b)=>Math.min(b.length,120)-Math.min(a.length,120))[0]||"";
 if(found.length<=125)return found.replace(/\.$/,"");
 const m=pattern.exec(found);
 if(!m)return clip(found,105);
 const near=Math.max(0,m.index-28);const start=near===0?0:found.lastIndexOf(" ",near)+1;const phrase=found.slice(start).trim();
 return clip((start?"…":"")+phrase,125).replace(/\.$/,"");
}
// Budget is a bounded, continuous influence, never a mandatory staffing cut-off.
// A strong independent delivery discipline can justify an additional specialist
// even on a modest budget; a large budget never creates an unnecessary role.
function budgetInfluence(b:StaffingBudget):number{
 if(b.amount===null||b.basis==="unknown"||b.basis==="qualified")return -0.35;
 return Math.max(-1.5,Math.min(1.5,Math.log10(Math.max(1,b.amount)/40000)));
}
export const PRINCIPAL_LABEL="Principal (Darian Rodriguez Heyman)";
const single=/\b(?:individual consultant only|single consultant|one consultant|part-time consulting contract|fractional (?:fundraising|development)|executive in residence|grant writing contractor)\b/i;
const uninformative=/^(?:rfp|rfq|itn|consultancy|consulting services|professional services|services|unknown|not recorded|scope has not been recorded)\.?$/i;
type Workstream={signal:Signal; evidence:string};
export function recommendStaffing(scope:string,budget:StaffingBudget):StaffingPlan {
 const source=clean(scope);
 const fragments=sourceFragments(scope);
 const cap=3; // Principal plus one or two scope delivery roles.
 const eligibilityWarning=single.test(source);
 const best=new Map<string,Workstream>();
 for(const s of signals){
  if(!s.pattern.test(source))continue;
  const existing=best.get(s.group);
  if(!existing||s.priority>existing.signal.priority)best.set(s.group,{signal:s,evidence:matchedEvidence(fragments,s.pattern)});
 }
 // Do not make generic strategy, research, data or implementation separate
 // personnel requirements when they are delivery facets of a specific domain.
 const specific=[...best.values()].some(w=>w.signal.priority>=8);
 if(specific&&best.get("strategy")?.signal.priority===2)best.delete("strategy");
 if(best.has("evaluation")&&best.get("research")?.signal.priority===5)best.delete("research");
 if(best.has("data-governance")&&best.get("governance")?.signal.tag==="Governance & operating model"&&!/operating model|distributed network|multilevel governance|organizational governance/i.test(source))best.delete("governance");
 if(best.has("web")&&best.get("technical")?.signal.priority===6)best.delete("technical");
 if(best.has("knowledge")&&best.has("web")&&!/website|web redesign|web development/i.test(source))best.delete("web");
 if(best.has("communications")&&best.has("web")&&!/website (?:redesign|launch|development|design|strategy|build)|web (?:redesign|development)|\bCMS\b/i.test(source))best.delete("web");
 if(best.has("communications")&&best.has("content")&&!/digital content|educational resource|content production/i.test(source))best.delete("content");
 if(/narrative case studies/i.test(source)&&best.has("research")){best.delete("communications");best.delete("content");}
 
 if(best.has("ai")&&best.get("technical")?.signal.priority===6&&!/platform|prototype|engineering|system/i.test(source))best.delete("technical");
 const work=[...best.values()].sort((a,b)=>{const ap=a.signal.priority,bp=b.signal.priority;if(ap>=8&&bp>=8)return (a.signal.pattern.exec(source)?.index??0)-(b.signal.pattern.exec(source)?.index??0)||bp-ap;return bp-ap;});
 const provisional=budget.amount===null||budget.basis==="unknown"||budget.basis==="qualified"||source.length<100||!specific||eligibilityWarning;
 // Darian owns principal-level client stewardship, quality and appropriate
 // stakeholder/strategic oversight; do not add a second facilitator by default.
 const principal:StaffingRole={label:PRINCIPAL_LABEL,skill:"project management",duties:"Lead the client relationship, strategic oversight, quality assurance and final delivery review."};
 const principalWork:Workstream[]=[];
 const delivery=work.filter(w=>{
  if(work.length>1&&w!==work[0]&&["engagement","implementation","strategy"].includes(w.signal.group)){
   principalWork.push(w);return false;
  }
  return true;
 });
 if(principalWork.length)principal.duties=clip(principal.duties+" Oversee "+principalWork.map(w=>w.signal.tag.toLowerCase()).join(", ")+"; scope: "+principalWork.map(w=>w.evidence).filter(Boolean).join("; "),300);
 if(!delivery.length){
  const duties=!source||uninformative.test(source)?"Confirm the actual scope, deliverables and specialist expertise before assigning a consultant.":"Clarify the required delivery expertise and outputs. Recorded scope: "+clip(source,210);
  return {roles:[principal,{label:"Delivery specialist (scope to confirm)",duties,skill:"project management"}],cap,provisional:true,budget,eligibilityWarning};
 }
 // One delivery owner is always present. A second is recommended only for a
 // materially different discipline, with budget modestly influencing the
 // decision. Budget and actual scope drive recommendations, not fee bands.
 const groups:Workstream[][]=[];
 const supporting=new Set(["implementation","engagement","learning","finance"]);
 const influence=budgetInfluence(budget);
 for(const w of delivery){
  const existing=groups.find(g=>g[0]!.signal.skill===w.signal.skill);
  if(existing){existing.push(w);continue;}
  const distinct=w.signal.priority>=8&&(!supporting.has(w.signal.group)||/training|coaching|financial sustainability|cost modeling|financing/i.test(source));
  const score=w.signal.priority+(w.evidence.length>=75?0.5:0)+influence;
  if(groups.length===0||(groups.length<2&&distinct&&score>=9.25&&!eligibilityWarning))groups.push([w]);else groups[0]!.push(w);
 }
 // Preserve the procurement's specific subject on short records (rather
 // than naming every evaluation bid "Evaluation Specialist"). Longer scope
 // records yield composable workstream titles with evidence-specific duties.
 const actionFor=(w:Workstream)=>{
  const group=w.signal.group;
  const actions:Record<string,string>={crm:"Own",enterprise:"Own",knowledge:"Own",web:"Own",technical:"Own","data-platform":"Own","data-governance":"Own",ai:"Lead",evaluation:"Lead",assessment:"Conduct",research:"Lead",communications:"Develop",content:"Develop",fundraising:"Lead",engagement:"Lead",learning:"Design and deliver",governance:"Advise on",procurement:"Lead",strategy:"Lead",finance:"Assess",implementation:"Develop"};
  // Verbatim scope phrases are included as evidence, not expanded into
  // unverified mandatory criteria, implementation obligations or credentials.
  return (actions[group]||"Lead")+" "+w.signal.tag.replace(/^(?!Salesforce|HubSpot|Workday|SharePoint)[A-Z][a-z]+/,v=>v.toLowerCase());
 };
 const subject=titleCase(fragments[0]||source).replace(/^[-–:\s]+|\.$/g,"").replace(/^(?:[A-Z0-9]+[-/]){1,}[A-Z0-9]+[. :–-]*/,"");
 const roles=groups.map((g,i)=>{
  const primary=g[0]!.signal;
  const secondary=g.slice(1).find(w=>w.signal.priority>=8&&w.signal.skill!==primary.skill);
  const compactSubject=source.length<105&&i===0&&groups.length===1&&subject.length>10;
  const title=compactSubject?clip(subject.replace(/\b(?:consultant|consultancy|services)\b\s*$/i,"").trim(),95):primary.tag+(secondary?" / "+secondary.signal.tag:"");
  const label=clip(title+(i===0?" lead":" specialist"),150);
  const unique=[...new Set(g.map(w=>w.evidence).filter(Boolean))];
  const evidence=unique.map(e=>clip(e,125)).join("; ");
  const duties=clip(g.map(actionFor).join("; ")+". RFP scope: "+evidence,300);
  return {label,duties,skill:primary.skill};
 });
 return {roles:[principal,...roles],cap,provisional,budget,eligibilityWarning};
}
