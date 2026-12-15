// Preserve the issuer text. Only a date at the start can identify a response deadline.
const months="january february march april may june july august september october november december".split(" ");
const pad=(n:number)=>String(n).padStart(2,"0");
export function deadlineParts(raw:string){
 const value=raw.trim();
 const iso=/^(\d{4}-\d{2}-\d{2})(?=[ ,]|$|T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{3})?Z$)/.exec(value);
 const english=/^([a-z]+) (\d{1,2}),? (\d{4})(?=[ ,]|$)/i.exec(value);
 const month=english?months.indexOf(english[1]!.toLowerCase())+1:0;
 if(!iso&&(!month||!english))return null;
 const day=iso?iso[1]!:english![3]+"-"+pad(month)+"-"+pad(Number(english![2]));
 const date=Date.parse(day+"T00:00:00Z");
 if(!Number.isFinite(date)||new Date(date).toISOString().slice(0,10)!==day)return null;
 const tail=value.slice((iso??english)![0].length).replace(/^,?\s*(?:at\s+|by\s+)?/i,"");
 return {day,date,tail};
}
const zones:Record<string,string>={ET:"America/New_York",CT:"America/Chicago",MT:"America/Denver",PT:"America/Los_Angeles",AKT:"America/Anchorage"};
const offsets:Record<string,number>={EST:5,EDT:4,CST:6,CDT:5,MST:7,MDT:6,PST:8,PDT:7,AKST:9,AKDT:8,HST:10,UTC:0,CET:-1,CEST:-2};
const cache=new Map<string,Intl.DateTimeFormat>();
function wall(zone:string,t:number){
 let fmt=cache.get(zone);
 if(!fmt){
   fmt=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
   cache.set(zone,fmt);
 }
 const parts=fmt.formatToParts(t);
 const p=(key:string)=>parts.find(x=>x.type===key)!.value;
 return p("year")+"-"+p("month")+"-"+p("day")+" "+p("hour")+":"+p("minute");
}
export function deadlineInstant(raw:string):number|null{
 const d=deadlineParts(raw);
 if(!d)return null;
 if(d.tail.startsWith("T")&&raw.trim()===d.day+d.tail)return Date.parse(raw.trim());
 const tail=d.tail.replace(/^(noon)\b/i,"12:00 pm")
  .replace(/\bPacific(?: Time)?(?: - Los Angeles)?$/i,"PT")
  .replace(/\bEastern(?: Time)?$/i,"ET")
  .replace(/\bCentral(?: Time)?$/i,"CT").replace(/\bMountain(?: Time)?$/i,"MT");
 const m=/^(\d{1,2}):(\d{2})\s*(a\.?m\.?|p\.?m\.?)?\s+(ET|EST|EDT|CT|CST|CDT|MT|MST|MDT|PT|PST|PDT|AKT|AKST|AKDT|HST|UTC|CET|CEST)(?: as stated)?$/i.exec(tail);
 if(!m)return null;
 let h=Number(m[1]);
 const min=Number(m[2]),ampm=m[3]?.toLowerCase(),key=m[4]!.toUpperCase();
 if(min>59||h>23||(ampm&&(h===0||h>12)))return null;
 if(ampm)h=h%12+(ampm.startsWith("p")?12:0);
 const local=d.date+(h*60+min)*60000;
 const offset=offsets[key];
 if(offset!==undefined)return local+offset*3600000;
 // Round trip all plausible US offsets. Spring gaps and ambiguous fall hours need review.
 const hits=[4,5,6,7,8,9].map(hours=>local+hours*3600000)
   .filter(t=>wall(zones[key]!,t)===d.day+" "+pad(h)+":"+pad(min));
 return hits.length===1?hits[0]!:null;
}

