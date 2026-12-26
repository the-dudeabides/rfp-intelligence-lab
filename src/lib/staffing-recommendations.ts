// One read-only projection for every opportunity, including future intake.
// Capability signals are composable workstreams, not mandatory personnel slots.
// Source evidence is recorded scope (or a verified scope detail); no external
// model, invented deliverable, candidate, fee, or registry mutation is needed.
export type StaffingRole = { label: string; duties: string; skill: string };
export type StaffingBudget = { amount: number | null; basis: "reported" | "published" | "range" | "qualified" | "unknown" };
export type StaffingPlan = { roles: StaffingRole[]; provisional: boolean; budget: StaffingBudget; eligibilityWarning: boolean; commercialReview: boolean };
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
 signal("Communications & messaging",/messaging framework|strategic messaging|audience-specific messaging|audience engagement strategy|\bmar[ -]?com{1,2}s?\b|communications|digital media|\bPR\b|campaigns|narrative|social media/i,"marketing communications","communications",10),
 signal("Brand & marketing strategy",/\bbrand(?:ing)?\b|rebranding|marketing|audience-specific/i,"marketing communications","communications",9),
 signal("Content & learning resources",/educational resource|digital content|content development|content production|content strategy|narrative case studies/i,"marketing communications","content",9),
 signal("Fundraising & donor development",/fundrais|grant writing|grant proposals|grant strategy|donor development|resource development (?:and grant|contractor)|direct solicitation/i,"fundraising","fundraising",10),
 signal("Stakeholder engagement & facilitation",/stakeholder (?:input|engagement|workshops|consultation|perspectives)|engage (?:city|elected|stakeholders|leadership)|community engagement|public engagement|facilitat|interviews|board[- ]directed|listening sessions/i,"facilitation","engagement",8),
 signal("Training & capacity building",/\btraining\b|coaching|curriculum|capacity[- ]building|accessible lessons|learning\/events|learning needs/i,"organizational development","learning",8),
 signal("Competency development & succession",/competency development|succession framework|succession planning|mediator pathways/i,"organizational development","governance",10),
 signal("Governance & operating model",/distributed network|multilevel governance|organizational governance|operating model|organizational renewal|governance framework|stewardship/i,"organizational development","governance",8),
 signal("Cybersecurity & privacy",/cybersecurity|information security assessment|security architecture|privacy impact assessment|penetration test|security audit/i,"technology consulting","security",10),
 signal("Accessibility & inclusive design",/accessibility audit|accessibility remediation|WCAG(?:\s+\d| compliance)|accessible design|accessibility testing/i,"web development","accessibility",10),
 signal("Change management & adoption",/change management|change readiness|change communications|organizational change strategy/i,"organizational development","change",9),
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
// Directional commercial comparison only. These are illustrative planning
// assumptions, not HPH actual rates, hours, margins, or a quote. Nothing is
// assigned/priced or saved. Work and coordination both create effort; budget
// influences the trade-off continuously, not through budget or headcount bands.
const planningRate=175, contributionReserve=0.25, principalHours=12, coordinationHours=8;
function effort(w:Workstream):number{
 const evidence=w.evidence;
 const implementation=/\b(?:build|develop|implement|migrat|integrat|design|deliver|test|remediat|deploy|configure)\w*\b/i.test(evidence);
 return (w.signal.priority>=8?20:10)+(implementation?16:0)+(evidence.length>90?6:0);
}
function planningCost(work:Workstream[],roleCount:number):number{
 return (principalHours+work.reduce((n,w)=>n+effort(w),0)+coordinationHours*roleCount)*planningRate/(1-contributionReserve);
}
function budgetPressure(b:StaffingBudget,cost:number):number{
 if(b.amount===null||b.basis==="unknown"||b.basis==="qualified")return 0.45;
 // Smoothly penalize coordination where the work already strains the fee.
 // No budget/headcount cap: independent critical work may still win.
 return 2.8*Math.log1p(Math.max(0,cost/Math.max(1,b.amount)-1));
}
export const PRINCIPAL_LABEL="Principal (Darian Rodriguez Heyman)";
const single=/\b(?:individual consultant only|single consultant|one consultant|part-time consulting contract|fractional (?:fundraising|development)|executive in residence|grant writing contractor)\b/i;
const uninformative=/^(?:rfp|rfq|itn|consultancy|consulting services|professional services|services|unknown|not recorded|scope has not been recorded)\.?$/i;
type Workstream={signal:Signal; evidence:string};
export function recommendStaffing(scope:string,budget:StaffingBudget):StaffingPlan {
 const source=clean(scope);
 const fragments=sourceFragments(scope);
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
  // Engagement strategy and planning usually belong with principal oversight.
  // When the scope explicitly calls for substantial independent facilitation
  // or strategy delivery, preserve it as an eligible delivery workstream.
  const materialEngagement=w.signal.group==="engagement"&&/multiple (?:workshops|sessions|interviews)|(?:conduct|facilitate|deliver|lead) (?:stakeholder |community |public )?(?:workshops|listening sessions|interviews)|focus groups|community consultations/i.test(w.evidence);
  const materialStrategy=w.signal.group==="strategy"&&/develop (?:a |the )?(?:strategic (?:and operational )?plan|business plan)|deliver (?:a |the )?strategic plan/i.test(w.evidence);
  if(work.length>1&&w!==work[0]&&["engagement","implementation","strategy"].includes(w.signal.group)&&!materialEngagement&&!materialStrategy){
   principalWork.push(w);return false;
  }
  return true;
 });
 if(principalWork.length)principal.duties=clip(principal.duties+" Oversee "+principalWork.map(w=>w.signal.tag.toLowerCase()).join(", ")+"; scope: "+principalWork.map(w=>w.evidence).filter(Boolean).join("; "),300);
 if(!delivery.length){
  const duties=!source||uninformative.test(source)?"Confirm the actual scope, deliverables and specialist expertise before assigning a consultant.":"Clarify the required delivery expertise and outputs. Recorded scope: "+clip(source,210);
  return {roles:[principal,{label:"Delivery specialist (scope to confirm)",duties,skill:"project management"}],provisional:true,budget,eligibilityWarning,commercialReview:false};
 }
 // Distinguish specialties, not just broad directory competency names.
 // Salesforce, data governance, security, and enterprise systems can all
 // share a technology-consulting competency but be different deliverables.
 const namedSystem=work.find(w=>["crm","enterprise","knowledge"].includes(w.signal.group));
 const family=(w:Workstream):string=>{
  const {skill,group}=w.signal;
  if(skill==="technology consulting"){
   if(group==="data-platform"&&namedSystem&&(namedSystem.signal.pattern.test(w.evidence)&&!/data (?:warehouse|lake)|separate data (?:architecture|infrastructure|platform)/i.test(w.evidence)||!/data (?:warehouse|lake|architecture|infrastructure|platform)/i.test(w.evidence)))return namedSystem.signal.group;
   return group;
  }
  // Assessment/research and communications/content are usually combined.
  // Accessibility is independent only when testing/remediation is stated.
  if(group==="accessibility")return "accessibility";
  return skill;
 };
 const related=(a:Workstream,b:Workstream):number=>{
  if(family(a)===family(b))return 3;
  if(a.signal.skill===b.signal.skill)return 2;
  const pair=new Set([a.signal.group,b.signal.group]);
  if(["evaluation","assessment","research","engagement","strategy","governance","learning","change","implementation"].filter(g=>pair.has(g)).length===2)return 1;
  if(["crm","enterprise","data-platform","technical","security","knowledge","data-governance","web","accessibility","ai"].filter(g=>pair.has(g)).length===2)return 1;
  return 0;
 };
 const groups:Workstream[][]=[];
 // An explicit short delivery window can make parallel expertise more useful.
 // Never use the proposal submission deadline as the project duration.
 const compressed=/\b(?:within|in) (?:two|three|four|[2-4]) weeks\b|\b(?:two|three|four|[2-4])[- ]week (?:delivery|engagement|implementation|project)\b/i.test(source);
 for(const w of delivery){
  const existing=groups.find(g=>family(g[0]!)===family(w));
  if(existing){existing.push(w);continue;}
  if(!groups.length){groups.push([w]);continue;}
  const closest=groups.map(g=>({g,affinity:Math.max(...g.map(v=>related(w,v)))})).sort((a,b)=>b.affinity-a.affinity||a.g.length-b.g.length)[0]!;
  const explicit=/\b(?:build|develop|implement|migrat|integrat|design|deliver|test|remediat|deploy|configure|conduct|evaluate|assess|audit)\w*\b/i.test(w.evidence);
  const distinct=w.signal.priority>=8;
  const value=(w.signal.priority-5)*0.8+(explicit?0.8:0)+(w.evidence.length>=75?0.35:0)+(closest.affinity===0?0.55:0)+(compressed?0.5:0);
  const coordination=2.45+0.5*Math.log1p(groups.length);
  const commercial=budgetPressure(budget,planningCost(work,groups.length+1));
  // Every materially independent workstream competes for its own role;
  // compatible responsibilities consolidate when separate staffing adds
  // too little delivery value relative to the coordination and fee burden.
  if(distinct&&value>coordination+commercial&&!eligibilityWarning)groups.push([w]);
  else closest.g.push(w);
 }
 const reliableBudget=budget.amount!==null&&budget.basis!=="unknown"&&budget.basis!=="qualified";
 const commercialReview=reliableBudget&&planningCost(work,groups.length)>budget.amount!;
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
  const duties=clip(g.map(actionFor).join("; ")+". RFP scope: "+evidence,600);
  return {label,duties,skill:primary.skill};
 });
 return {roles:[principal,...roles],provisional:provisional||commercialReview,budget,eligibilityWarning,commercialReview};
}

// Service-area metadata uses the same scope signals, before staffing budget
// or role consolidation. Tags can therefore represent several workstreams.
export function scopeServiceSkills(scope:string):string[]{
 const source=clean(scope);
 const matched=signals.filter(s=>s.pattern.test(source));
 const substantive=matched.filter(s=>s.priority>=8);
 return [...new Set((substantive.length?substantive:matched).map(s=>s.skill))];
}

