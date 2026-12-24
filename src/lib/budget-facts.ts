import type { Opportunity } from "./registry-model";

export type BudgetFacts =
 | { kind:"ceiling"; amount:number; qualified:boolean }
 | { kind:"range"; low:number; high:number }
 | { kind:"published"; amount:number }
 | { kind:"unknown" };

// The registry's Published USD and Budget basis must agree. Secondary reports
// embedded in an unknown basis never become published amounts.
export function budgetFacts(o: Pick<Opportunity,"budget"|"basis">):BudgetFacts {
 const amount=o.budget, basis=o.basis.trim();
 if(amount===null||!Number.isFinite(amount)||amount<0)return {kind:"unknown"};
 const range=/^range\s+(?:USD\s+)?\$?([\d,]+(?:\.\d+)?)\s*[-–]\s*\$?([\d,]+(?:\.\d+)?)(?:\s|$)/i.exec(basis);
 if(range){
  const low=Number(range[1]!.replaceAll(",","")),high=Number(range[2]!.replaceAll(",",""));
  return Number.isFinite(low)&&high===amount&&low<=high?{kind:"range",low,high}:{kind:"unknown"};
 }
 if(/^ceiling\b/i.test(basis)){
  const stated=/^ceiling\s+(?:USD\s+)?\$?([\d,]+(?:\.\d+)?)(?:\s|$)/i.exec(basis);
  if(stated&&Number(stated[1]!.replaceAll(",",""))!==amount)return {kind:"unknown"};
  return {kind:"ceiling",amount,qualified:/\b(?:per|annual|yearly|optional|renewal|monthly)\b/i.test(basis)};
 }
 if(/^(?:fixed|published)\b/i.test(basis))return {kind:"published",amount};
 return {kind:"unknown"};
}
export function comparableCeiling(o:Pick<Opportunity,"budget"|"basis">):number|null {
 const f=budgetFacts(o);
 return f.kind==="ceiling"&&!f.qualified?f.amount:null;
}
