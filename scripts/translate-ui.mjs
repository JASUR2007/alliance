import fs from 'node:fs';

const source=fs.readFileSync('frontend/src/maya/main.tsx','utf8');
const dict=fs.readFileSync('frontend/src/maya/uz.ts','utf8');
const strings=new Set([...dict.matchAll(/^  "([^"]+)": "([^"]+)"/gm)].flatMap(m=>[m[1],m[2]]));
for(const m of source.matchAll(/['\" ]([^'\"`\r\n]{2,})['\"]/g)){if(/[a-zA-Z]/.test(m[1]))strings.add(m[1].trim());}
const list=[...strings];const result={};let next=0;
async function worker(){while(next<list.length){const batch=list.slice(next,next+=12);const url='https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ru&dt=t&q='+encodeURIComponent(batch.join('\n'));
const response=await fetch(url);if(!response.ok)throw Error(response.status);const data=await response.json();const lines=data[0].map(row=>row[0]).join('').split('\n');if(lines.length===batch.length)batch.forEach((s,i)=>result[s]=lines[i]);else for(const s of batch){const d=await(await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ru&dt=t&q='+encodeURIComponent(s))).json();result[s]=d[0].map(r=>r[0]).join('');}}}
await Promise.all(Array.from({length:4},worker));
fs.writeFileSync('frontend/src/maya/ru.json',JSON.stringify(result,null,2)+'\n');console.log('Translated',Object.keys(result).length);

