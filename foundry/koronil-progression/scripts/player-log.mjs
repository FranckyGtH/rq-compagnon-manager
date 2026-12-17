import { escapeHTML } from './core.mjs';
import { trainingStats } from './season-training.mjs';
import { downtimeStatuses, downtimeTypes } from './downtime-rules.mjs';

export const playerLogFlag='companionManagerPlayerLog';
export const playerLogData=document=>document?.flags?.world?.[playerLogFlag];
export function playerLogDocuments(actor) {
  return Array.from(game.journal?.contents??[]).filter(document=>playerLogData(document)?.actorUuid===actor.uuid);
}
export function readPlayerLog(actor,user=game.user) {
  if(actor.isToken||actor.inCompendium||actor.isEmbedded)return null;
  const documents=playerLogDocuments(actor);
  if(documents.length!==1)return null;
  const document=documents[0],data=playerLogData(document);
  const explicitOwner=Number(actor.ownership?.[user?.id])===3;
  if(data.schema!==1||!user?.isGM&&(!explicitOwner||document.ownership?.[user.id]!==2||!document.testUserPermission?.(user,'OBSERVER')))return null;
  return data;
}
export function playerLogActivityCards(events) {
  const grouped=new Map(),esc=escapeHTML;
  for(const event of events) {
    if(!grouped.has(event.id))grouped.set(event.id,[]);
    grouped.get(event.id).push(event);
  }
  const date=value=>String(value??'').replace('T',' ').replace(/\.\d+Z$/,' UTC');
  const label=status=>downtimeStatuses[status]??status??'Unknown';
  const signed=n=>n>0?'+'+n:String(n);
  return [...grouped.values()].sort((a,b)=>String(b.at(-1).at).localeCompare(String(a.at(-1).at))).map(history=>{
    const current=history.at(-1);
    const progress=`${esc(current.invested)} DP invested${current.required!=null?` / ${esc(current.required)} DP required`:''}${current.convertedDP?` · ${esc(current.convertedDP)} DP converted to TP`:''}`;
    const steps=history.map((event,index)=>{
      const before=history[index-1],changes=[];
      if(!before)changes.push(`${esc(label(event.status))} · ${esc(event.invested)} DP invested${event.convertedDP?` · ${esc(event.convertedDP)} DP converted to TP`:''}`);
      else {
        if(before.invested!==event.invested)changes.push(`${signed(event.invested-before.invested)} DP · ${esc(before.invested)} → ${esc(event.invested)} invested`);
        if(before.status!==event.status)changes.push(`${esc(label(before.status))} → ${esc(label(event.status))}`);
        if((before.convertedDP??0)!==(event.convertedDP??0))changes.push(`DP converted to TP: ${esc(before.convertedDP??0)} → ${esc(event.convertedDP??0)}`);
        if(before.title!==event.title)changes.push(`Renamed: ${esc(before.title)} → ${esc(event.title)}`);
        if(before.type!==undefined&&before.type!==event.type)changes.push(`Type: ${esc(downtimeTypes[event.type]??event.type)}`);
        if(before.required!==undefined&&before.required!==event.required)changes.push(`DP required: ${esc(event.required??'Hidden / not set')}`);
      }
      const response=(!before||before.response!==event.response)&&event.response?`<p class="kp-dt-text"><strong>DM response:</strong> ${esc(event.response)}</p>`:'';
      const objective=before?.description!==undefined&&before.description!==event.description?`<p class="kp-dt-text"><strong>Updated objective:</strong> ${esc(event.description||'—')}</p>`:'';
      return `<li><strong>${esc(date(event.at))}</strong>${changes.length?' · '+changes.join(' · '):''}${objective}${response}</li>`;
    });
    return `<article class="kp-downtime-card"><h4>${esc(current.title)}</h4><p>${current.type?esc(downtimeTypes[current.type]??current.type)+' · ':''}${esc(label(current.status))} · ${progress}</p>${current.description?`<p class="kp-dt-text"><strong>Objective:</strong> ${esc(current.description)}</p>`:''}<p class="kp-dt-text"><strong>Latest DM response:</strong> ${esc(current.response||'No published response.')}</p><details><summary>Progress history (${steps.length})</summary><ol>${steps.join('')}</ol></details></article>`;
  }).join('');
}
export function renderPlayerLog(screen,actor) {
  const data=readPlayerLog(actor),esc=escapeHTML;
  screen.innerHTML='<h3>Characteristic ticks</h3>'+(data?.publishedAt
    ?'<p>Read only · Last published: '+esc(data.publishedAt)+'</p><dl class="kp-tick-balances">'+Object.entries(trainingStats).map(([key,label])=>`<div><dt>${label}</dt><dd>${esc(data.ticks[key]??0)}</dd></div>`).join('')+'</dl>'
    :'<p>Your DM has not published a logbook for this character yet.</p>')
    +'<h3>Downtime history</h3>'+(data?.events?.length?playerLogActivityCards(data.events):'<p>No downtime results in the logbook yet.</p>');
}
