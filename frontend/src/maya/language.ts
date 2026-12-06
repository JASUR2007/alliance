import translations from './ru.json';
import {displayDate} from './dates';
const russian:Record<string,string>=translations;
export const currentLanguage=()=>localStorage.getItem('maya-language')||'uz';
export function translate(value:string):string{
  if(currentLanguage()!=='ru')return value;
  if(russian[value])return russian[value];
  if(value.includes(' · '))return value.split(' · ').map(translate).join(' · ');
  const numbered=value.match(/^(.+?) (\d+|A|B|C)$/);
  if(numbered&&russian[numbered[1]])return russian[numbered[1]]+' '+numbered[2];
  return value.replace(/\bsoat\b/g,'ч').replace(/\bta yozuv\b/g,'записей').replace(/\byozuv\b/g,'записей').replace(/\bkun\b/g,'дней');
}
export function localizePage(root:HTMLElement){
  const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  while(walk.nextNode()){
    const node=walk.currentNode as Text;
    if(node.parentElement?.closest('script,style,textarea'))continue;
    const text=node.data.trim(),translated=displayDate(node.parentElement?.closest('.chat-answer')?text:translate(text));
    if(text&&translated!==text)node.data=node.data.replace(text,translated);
  }
  root.querySelectorAll<HTMLElement>('[placeholder],[title],[aria-label]').forEach(node=>{
    for(const attr of ['placeholder','title','aria-label']){const value=node.getAttribute(attr);if(value)node.setAttribute(attr,translate(value));}
  });
}
