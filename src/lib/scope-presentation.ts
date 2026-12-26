// Shared, pure presentation contract. Canonical rows and their signed values are unchanged.
export type ScopeLevel = "reviewed" | "notice" | "recorded" | "limited";
export type ScopeDetail = { overview:string; components:string[]; source?:string; level?:ScopeLevel; document?:string; budgetEvidence?:{label:string;source:string} };
export type ScopeEnvelope = { id:string; version:number; url:string; scope:string; detail:ScopeDetail };
const levels = new Set<string>(["reviewed","notice","recorded","limited"]);
const plain = (v:unknown,max:number):v is string => typeof v==="string"&&v.trim().length>0&&v.length<=max;
function safeEvidenceUrl(value:unknown):value is string {
 if(!plain(value,2048))return false;
 try{const url=new URL(value);return (url.protocol==="https:"||url.protocol==="http:")&&!url.username&&!url.password;}catch{return false;}
}
function validBudgetEvidence(value:unknown):boolean {
 if(value===undefined)return true;
 if(!value||typeof value!=="object")return false;
 const v=value as Record<string,unknown>;
 return plain(v["label"],180)&&safeEvidenceUrl(v["source"]);
}
export function validScopeDetail(value:unknown):value is ScopeDetail {
 if(!value||typeof value!=="object")return false;
 const v=value as Record<string,unknown>;
 return plain(v["overview"],2400)&&Array.isArray(v["components"])&&v["components"].length<=8&&
   v["components"].every(c=>plain(c,400))&&typeof v["level"]==="string"&&levels.has(v["level"])&&
   (v["source"]===undefined||plain(v["source"],2048))&&
   (v["document"]===undefined||safeEvidenceUrl(v["document"]))&&validBudgetEvidence(v["budgetEvidence"]);
}
export function boundScopeDetail(o:{id:string;version:number;url:string;scope:string},value:unknown):ScopeDetail|undefined{
 if(!value||typeof value!=="object")return;
 const e=value as Partial<ScopeEnvelope>;
 if(e.id!==o.id||e.version!==o.version||e.url!==o.url||e.scope!==o.scope||
    !validScopeDetail(e.detail)||e.detail.source!==undefined&&e.detail.source!==o.url)return;
 return e.detail;
}
// Future discovery stores this format in the existing Scope cell. Reject malformed
// sections, never treat an unmarked historical string as a reviewed description.
export function structuredScope(raw:string):ScopeDetail|undefined {
 const m=/^Scope detail level: (reviewed|notice|recorded|limited)\r?\nScope overview:\r?\n([\s\S]+?)(?:\r?\nCore scope components:\r?\n([\s\S]*))?$/.exec(raw.trim());
 if(!m)return;
 const components=m[3]?m[3].split(/\r?\n/).filter(Boolean):[];
 if(!components.every(line=>line.startsWith("- ")))return;
 const detail:ScopeDetail={level:m[1] as ScopeLevel,overview:m[2]!.trim(),components:components.map(line=>line.slice(2).trim())};
 if(!validScopeDetail(detail))return;
 if(detail.level==="reviewed"&&detail.components.length<3)return;
 return detail;
}
export function scopeDetailNotice(detail:ScopeDetail):string{
 if(detail.level==="reviewed")return "";
 if(detail.level==="notice")return "Based on the available notice; consult the RFP for complete requirements.";
 if(detail.level==="recorded")return "Based on recorded procurement research; confirm details against the RFP.";
 if(detail.level==="limited")return "Source detail limited. Review the RFP for the full scope.";
 return detail.source?"":"Recorded scope may be incomplete. Review the RFP for details.";
}
