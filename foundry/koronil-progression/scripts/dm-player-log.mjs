import { escapeHTML } from './core.mjs';
import { requireGM } from './gm-application.mjs';
import { dmDossiers } from './manager-state.mjs';
import { trainingStats } from './season-training.mjs';
import { publicDowntimeActivity } from './downtime-rules.mjs';
import { playerLogFlag, playerLogData, playerLogDocuments, playerLogActivityCards } from './player-log.mjs';
import { verifyDMExchange } from './dm-synchronization.mjs';

const playerLogPath='flags.world.'+playerLogFlag;
const playerLogBusy=new Set();
export function eligiblePlayerLogUsers(actor) {
  requireGM();
  return Array.from(game.users??[]).filter(user=>!user.isGM&&Number(actor.ownership?.[user.id])===3);
}
function publicLogPages(data) {
  const esc=escapeHTML;
  return [
    {name:'Characteristic ticks',type:'text',text:{format:1,content:'<h2>Characteristic ticks</h2><p>Last published: '+esc(data.publishedAt)+'</p><ul>'+Object.entries(trainingStats).map(([key,label])=>`<li>${label}: ${esc(data.ticks[key])}</li>`).join('')+'</ul>'}},
    {name:'Downtime history',type:'text',text:{format:1,content:'<h2>Downtime history</h2>'+playerLogActivityCards(data.events)}}
  ];
}
async function setPlayerLogOwnership(document,desired) {
  const current=document.ownership??{};
  const ownership={...Object.fromEntries(Object.keys(current).map(id=>[id,0])),...desired};
  if(Object.entries(ownership).every(([id,level])=>current[id]===level))return;
  // Foundry v14 validates this field as a map of IDs to numeric levels.
  // Revoke with NONE (0), never nested deletion markers or null values.
  await document.update({ownership});
  const actual=document.ownership??{};
  if(actual.default!==0||Object.keys({...actual,...ownership}).some(id=>Number(actual[id]??0)!==Number(ownership[id]??0)))throw new Error('Could not verify player logbook permissions.');
}
export async function publishPlayerLog(actor,{recipients=null}={}) {
  requireGM();
  if(actor.type!=='character'||actor.isToken||actor.isEmbedded||actor.inCompendium)throw new Error('Select a world character.');
  if(playerLogBusy.has(actor.uuid))return false;
  playerLogBusy.add(actor.uuid);
  try{
    const docs=playerLogDocuments(actor);
    if(docs.length>1)throw new Error('Duplicate player logbooks. Review them in the Journal directory.');
    const document=docs[0],previous=playerLogData(document);
    if(!document&&recipients===null)return false;
    if(!game.journal)throw new Error('The Journal directory is unavailable.');
    if(document&&Array.from(document.pages??[]).some(page=>!['Characteristic ticks','Downtime history'].includes(page.name)||Object.values(page.ownership??{}).some(level=>level>0))) {
      await setPlayerLogOwnership(document,{default:0});
      throw new Error('Unexpected logbook pages or page permissions. Review the journal before publishing.');
    }
    const eligible=new Set(eligiblePlayerLogUsers(actor).map(user=>user.id));
    if(recipients!==null&&recipients.some(id=>!eligible.has(id)))throw new Error('Only explicitly assigned character Owners may read this logbook.');
    const selected=recipients??Object.keys(document.ownership??{}).filter(id=>eligible.has(id)&&document.ownership[id]===2);
    const ownership={default:0,...Object.fromEntries(selected.map(id=>[id,2]))};
    // Narrow access before preparing new content, and grant new access only after publishing it.
    if(document) {
      const restricted={default:0,...Object.fromEntries(selected.filter(id=>document.ownership?.[id]===2).map(id=>[id,2]))};
      await setPlayerLogOwnership(document,restricted);
    }
    const dossier=dmDossiers.get(actor.uuid)?.data;
    if(!dossier||actor.flags?.world?.companionManager?.active||dossier.progression.active||dossier.downtimePending||dossier.characteristicPending||dossier.synchronizationPending||dossier.resynchronizationPending)throw new Error('Finish the pending character operation before publishing the player logbook.');
    verifyDMExchange(actor);
    const ticks=Object.fromEntries(Object.keys(trainingStats).map(key=>[key,dossier.progression.statTicks?.[key]??0]));
    const events=[...(previous?.events??[])], at=new Date().toISOString();
    for(const activity of dossier.downtime?.activities??[]) {
      const {id,title,status,invested,convertedDP=0,response,description,type,required}=publicDowntimeActivity(activity);
      const event={id,title,status,invested,convertedDP,response,description,type,required};
      const index=events.findLastIndex(entry=>entry.id===id),last=events[index];
      if(!last||Object.entries(event).some(([key,value])=>last[key]!==undefined&&last[key]!==value))events.push({...event,at});
      else if(['description','type','required'].some(key=>last[key]===undefined))events[index]={...last,description,type,required};
    }
    const changed=!previous||JSON.stringify(previous.ticks)!==JSON.stringify(ticks)||JSON.stringify(events)!==JSON.stringify(previous.events);
    const needsRender=changed||previous?.layout!==2;
    const data={schema:1,layout:2,actorUuid:actor.uuid,publishedAt:changed?at:previous.publishedAt,ticks,events};
    const name=actor.name+' — Player logbook';
    const pages=publicLogPages(data);
    if(!document){
      const journalClass=foundry.documents?.JournalEntry??globalThis.JournalEntry;
      if(!journalClass||!await journalClass.create({name,ownership,flags:{world:{[playerLogFlag]:data}},pages}))throw new Error('Could not create the player logbook.');
    }else{
      if(needsRender) {
        const existing=Array.from(document.pages??[]);
        if(existing.some(page=>!pages.some(expected=>expected.name===page.name)))throw new Error('The logbook contains unrelated pages. Move them out before publishing.');
        for(const page of pages){
          const current=existing.find(item=>item.name===page.name);
          if(current)await document.updateEmbeddedDocuments('JournalEntryPage',[{_id:current.id,'text.content':page.text.content}]);
          else await document.createEmbeddedDocuments('JournalEntryPage',[page]);
        }
        if(!await document.update({name,[playerLogPath]:data}))throw new Error('Could not publish the player logbook.');
      }
      if(recipients!==null)await setPlayerLogOwnership(document,ownership);
    }
    return true;
  }finally{playerLogBusy.delete(actor.uuid);}
}
export async function refreshPublishedPlayerLog(actor) {
  try{await publishPlayerLog(actor);}
  catch(error){ui.notifications.warn('Private data saved; player logbook not refreshed. '+error.message);}
}
