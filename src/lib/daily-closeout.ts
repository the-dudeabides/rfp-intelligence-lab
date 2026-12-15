import { createHash } from "node:crypto";

export const dayET = (now:number) =>
  new Intl.DateTimeFormat("sv-SE",{timeZone:"America/New_York"}).format(now).replaceAll("-","");

export const notices = {
  digest:"",
  personal:"",
  canary:"Controlled delivery verification. No opportunity or action is attached.",
  partial:"Discovery was incomplete. Review the search and held leads before closing the run.",
  blocked:"Ingestion stopped. Check staging, claims, signed receipts and the writer before resuming.",
  delivery:"Delivery is uncertain. Check the attempt and Gmail Sent before any further action.",
  missing:"Scheduled closeout is overdue. Inspect the discovery task and runner history."
};
export type Kind = keyof typeof notices;

// The producer supplies independently reconciled request IDs, never email content.
export function closeout(kind:Kind, ids:string[], now=Date.now()){
  if(!Object.hasOwn(notices,kind)||!Array.isArray(ids)||ids.some(x=>typeof x!=="string"||!/^req-daily-[a-f0-9]{32}$/.test(x))||
     new Set(ids).size!==ids.length||(kind!=="digest"&&kind!=="personal"&&ids.length))throw Error("Invalid closeout");
  const requestId="mail-"+kind+"-"+dayET(now);
  const rowHash=createHash("sha256").update(JSON.stringify([requestId,[...ids].sort()])).digest("hex");
  return {requestId,rowHash};
}
