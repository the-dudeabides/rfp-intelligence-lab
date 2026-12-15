// Node 24. No network, no credentials and no dispatch.
import {readFileSync} from "node:fs";
import {closeout} from "../src/lib/daily-closeout.ts";
const [mode,release,kind]=process.argv.slice(2);
if(!["preview","daily"].includes(mode)||!/^[a-f0-9]{40}$/.test(release))throw Error("Invalid mode or release");
const {requestId,rowHash}=closeout(kind,JSON.parse(readFileSync(0,"utf8")));
console.log(["rfph1",mode,release,requestId,rowHash].join(" "));
