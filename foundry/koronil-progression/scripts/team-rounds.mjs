import { escapeHTML, listActors } from './core.mjs';
import { canSaveNotes, checkNativeNotesSideEffects, parseQuantity } from './distribution.mjs';
import { requireGM } from './gm-application.mjs';
import { checkDMPack, dmPackId } from './dm-compendium.mjs';
import { dmDossiers } from './manager-state.mjs';
import { verifyDMExchange, publishDMExchange, resumeDMExchange } from './dm-synchronization.mjs';
import { readPlayerActor } from './player-rules.mjs';
import { readReadableDistribution, writeReadableDistribution } from './readable-notes.mjs';
import { seasons } from './season-training.mjs';

const groupFlag='companionManagerGroups';
const groupPath='flags.world.'+groupFlag;
const groupResources=['xp','tp','dp'];
const groupCopy=value=>JSON.parse(JSON.stringify(value));
const groupID=()=>globalThis.crypto?.randomUUID?.()??foundry.utils.randomID(32);
const groupBusy=new Set();
const groupPack=(write=false)=>checkDMPack(game.packs?.get(dmPackId),{write});
const groupData=document=>document?.flags?.world?.[groupFlag];
const groupName=value=>{
  const name=String(value??'').trim();
  if(!name||name.length>100)throw new Error('Enter a name of 1–100 characters.');
  return name;
};
export function groupActors() {
  requireGM();
  return listActors(game.actors,game.user,'gm').filter(actor=>!actor.isToken&&!actor.isEmbedded&&!actor.inCompendium);
}
async function groupDocument(pack,id,kind) {
  const document=await pack.getDocument(id), data=groupData(document);
  if(data?.schema!==1||data.kind!==kind)throw new Error('This Manager journal is missing or incompatible.');
  return {document,data:groupCopy(data)};
}
export async function listManagerGroups() {
  const pack=groupPack();
  // Read only the small directory index. Character journals contain full backups.
  const index=await pack.getIndex({fields:[groupPath]});
  return Array.from(index.values()).filter(entry=>groupData(entry)?.schema===1).map(entry=>({id:entry._id??entry.id,...groupCopy(groupData(entry))}));
}
function groupJournalPage(data) {
  const esc=escapeHTML;
  if(data.kind==='team')return '<h2>'+esc(data.name)+'</h2><ul>'+data.members.map(member=>'<li>'+esc(member.name)+' · '+esc(member.uuid)+'</li>').join('')+'</ul><p>See Distribution Rounds for this team’s history.</p>';
  return '<h2>'+esc(data.name)+'</h2><p>'+esc(data.teamName)+' · '+esc(data.createdAt)+'</p>'+(data.cancellation?'<p>Cancellation requested: '+esc(data.cancellation.at)+'</p>':'')+'<table><thead><tr><th>Character</th><th>XP</th><th>TP</th><th>DP</th><th>Seasonal rewards</th><th>Publication</th></tr></thead><tbody>'+data.rows.map(row=>'<tr><td>'+esc(row.name)+' · '+esc(row.uuid)+'</td>'+groupResources.map(key=>'<td>'+esc(row.amounts[key])+'</td>').join('')+'<td>'+esc(row.seasons.join(', '))+'</td><td>'+esc(row.closedAs??row.error??row.publishedAt??'Pending')+'</td></tr>').join('')+'</tbody></table><p>Review live request and application status in the DM Manager. Applied details are in each character dossier.</p>';
}
async function saveGroupDocument(pack,id,data,expectedRevision) {
  requireGM();checkDMPack(pack,{write:true});
  const record={...data,revision:groupID()},name=(data.kind==='team'?'Team — ':'Round — ')+data.name;
  if(!id) {
    const document=await pack.documentClass.create({name,ownership:{default:0},flags:{world:{[groupFlag]:record}},pages:[{name:data.kind==='team'?'Team':'Distribution',type:'text',text:{format:1,content:groupJournalPage(record)}}]},{pack:pack.collection});
    id=document?.id;
  } else {
    const {document,data:current}=await groupDocument(pack,id,data.kind);
    if(current.revision!==expectedRevision)throw new Error('This journal changed in another window. Refresh and retry.');
    if(!await document.update({name,[groupPath]:record}))throw new Error('Manager journal could not be saved.');
    const page=Array.from(document.pages??[])[0];
    if(page)try{await document.updateEmbeddedDocuments('JournalEntryPage',[{_id:page.id,'text.content':groupJournalPage(record)}]);}
    catch(error){ui.notifications.warn('Manager data saved; the readable journal page could not be updated: '+error.message);}
  }
  const saved=await groupDocument(pack,id,data.kind);
  if(saved.data.revision!==record.revision)throw new Error('Manager journal save could not be verified.');
  return {id,...saved.data};
}
export async function saveManagerTeam({id=null,revision=null,name,actorUuids}) {
  const pack=groupPack(true), actors=new Map(groupActors().map(actor=>[actor.uuid,actor]));
  const selected=[...new Set(actorUuids)];
  if(!selected.length||selected.some(uuid=>!actors.has(uuid)))throw new Error('Select at least one available world character.');
  return saveGroupDocument(pack,id,{schema:1,kind:'team',name:groupName(name),members:selected.map(uuid=>({uuid,name:actors.get(uuid).name}))},revision);
}
async function roundActorData(uuid) {
  const actor=groupActors().find(candidate=>candidate.uuid===uuid);
  if(!actor)throw new Error('Character missing from the world.');
  const ref=actor.flags?.world?.companionManager,pack=groupPack();
  if(ref?.schema!==2||ref.dossier?.pack!==dmPackId)throw new Error('Initialize this character’s dossier in Maintenance.');
  const document=await pack.getDocument(ref.dossier.id),data=document?.flags?.world?.companionManagerDM;
  if(data?.schema!==1||data.actorUuid!==uuid||data.progression?.schema!==1||!Array.isArray(data.progression.history))throw new Error('Private character dossier is unavailable.');
  dmDossiers.set(uuid,{document,data:groupCopy(data)});
  return {actor,data};
}
function savedRoundNotes(actor) {
  const snapshot=readPlayerActor(actor,game.user,'gm');
  return {snapshot,saved:readReadableDistribution(actor.system.background.biography,snapshot)};
}
const actorRoundLocked=(actor,data)=>actor.flags.world.companionManager.active||data.progression.active||data.characteristicPending||data.downtimePending||data.synchronizationPending||data.resynchronizationPending;
const hasRoundChoice=draft=>draft.entries.length||(draft.downtime?.requests??[]).length||(draft.seasons??[]).some(reward=>reward.choice!=='pending');
const hasOpenRoundDraft=draft=>groupResources.some(key=>draft.amounts[key]>0)||Boolean(draft.seasons?.length)||Boolean(hasRoundChoice(draft));
const groupLinkMatches=(link,round,row)=>link?.id===round.id&&link.publication===row.publication;
const cancelledRoundRow=(data,round,row)=>(data.distributionCancellations??[]).find(event=>groupLinkMatches(event.round,round,row));
export async function cancelUnappliedDistribution(actor,expectedFingerprint) {
  requireGM();
  const {data}=await roundActorData(actor.uuid),{snapshot,saved}=savedRoundNotes(actor);
  if(actorRoundLocked(actor,data))throw new Error('Recover the interrupted Manager operation before cancelling.');
  if(saved.fingerprint!==expectedFingerprint)throw new Error('The saved request changed. Reload and review it before cancelling.');
  if(saved.format!==6||!hasOpenRoundDraft(saved.draft))throw new Error('No open distribution to cancel.');
  const event={id:groupID(),at:new Date().toISOString(),dm:game.user.id,round:data.synchronization?.distributionRound??null,revision:saved.sharedRevision,amounts:saved.draft.amounts,seasons:saved.draft.seasons,entries:saved.draft.entries,requests:saved.draft.downtime?.requests??[]};
  const draft={...saved.draft,amounts:{xp:0,tp:0,dp:0},entries:[],seasons:[],downtime:{...saved.draft.downtime,requests:[]}};
  const notes=writeReadableDistribution(actor.system.background.biography,draft,snapshot,game.user,saved.fingerprint,event.id);
  await publishDMExchange(actor,notes,saved.fingerprint,null,event);
  return event;
}
function checkRoundAvailable(actor,data,saved) {
  if(actorRoundLocked(actor,data))throw new Error('An interrupted operation needs recovery in Maintenance.');
  if(!canSaveNotes(actor,game.user,'gm'))throw new Error('Character notes cannot be updated.');
  if(saved.present&&saved.format!==6)throw new Error('Migrate the character in Maintenance before publishing.');
  if(hasOpenRoundDraft(saved.draft))throw new Error('Existing distribution or requests. Exclude this character or finish the distribution first.');
  verifyDMExchange(actor);
  checkNativeNotesSideEffects(actor);
}
export async function previewManagerRound({teamId,name,amounts,seasonList,exceptions={},isDirty=()=>false}) {
  const pack=groupPack(true), {data:team}=await groupDocument(pack,teamId,'team');
  const defaults=Object.fromEntries(groupResources.map(key=>[key,parseQuantity(amounts[key])]));
  if(!Array.isArray(seasonList)||seasonList.length>100||seasonList.some(season=>!seasons.includes(season)))throw new Error('Invalid seasonal rewards.');
  const title=groupName(name),rows=[];
  for(const member of team.members) {
    const exception=exceptions[member.uuid]??{};
    const row={...member,included:!exception.excluded,amounts:Object.fromEntries(groupResources.map(key=>[key,exception.excluded||exception[key]==null||exception[key]===''?defaults[key]:parseQuantity(exception[key])])),seasons:exception.skipSeasons?[]:[...seasonList],error:null};
    rows.push(row);
    if(!row.included)continue;
    try {
      if(isDirty(row.uuid))throw new Error('Unsaved DM draft. Save or reload it before sending.');
      if(!groupResources.some(key=>row.amounts[key]>0)&&!row.seasons.length)throw new Error('No rewards to send.');
      const {actor,data}=await roundActorData(row.uuid);
      const {saved}=savedRoundNotes(actor);
      row.name=actor.name;
      checkRoundAvailable(actor,data,saved);
      row.beforeRevision=saved.sharedRevision??null;
    }catch(error){row.error=error.message;}
  }
  return {name:title,teamId,teamName:team.name,teamRevision:team.revision,defaults,seasonList,rows};
}
export async function createManagerRound(preview) {
  const pack=groupPack(true),{data:team}=await groupDocument(pack,preview.teamId,'team');
  if(team.revision!==preview.teamRevision)throw new Error('Team membership changed. Preview the distribution again.');
  const included=preview.rows.filter(row=>row.included);
  if(!included.length||included.some(row=>row.error))throw new Error('Resolve or exclude blocked recipients, then preview again.');
  const data={schema:1,kind:'round',name:groupName(preview.name),teamId:preview.teamId,teamName:preview.teamName,defaults:preview.defaults,seasonList:preview.seasonList,excluded:preview.rows.filter(row=>!row.included).map(({uuid,name})=>({uuid,name})),createdAt:new Date().toISOString(),dm:game.user.id,rows:included.map(({uuid,name,amounts,seasons,beforeRevision})=>({uuid,name,amounts,seasons,beforeRevision,publication:groupID(),publishedAt:null,error:null}))};
  return saveGroupDocument(pack,null,data,null);
}
async function sendRoundRecipient(round,row,isDirty) {
  if(isDirty(row.uuid))throw new Error('Unsaved DM draft. Save or reload before resuming.');
  const {actor,data}=await roundActorData(row.uuid);
    const {snapshot,saved}=savedRoundNotes(actor);
  const link={id:round.id,publication:row.publication};
  if(data.progression.history.some(tx=>tx.plan?.distributionRound?.publication===row.publication))return;
  if(data.synchronizationPending?.distributionRound?.publication===row.publication) {
    await resumeDMExchange(actor);
    return;
  }
  if(data.synchronization?.distributionRound?.publication===row.publication) {
    // Publication reached the dossier. Never send the points again.
    if(actorRoundLocked(actor,data))throw new Error('Already published. Recover the character’s update lock in Maintenance.');
    verifyDMExchange(actor);
    return;
  }
  checkRoundAvailable(actor,data,saved);
  if((saved.sharedRevision??null)!==row.beforeRevision)throw new Error('The saved publication changed after preview. Review this character; no points were sent.');
  const draft={...saved.draft,amounts:row.amounts,seasons:row.seasons.map((season,index)=>({id:row.publication+'-'+index,season,choice:'pending',stat:null,start:null}))};
  const notes=writeReadableDistribution(actor.system.background.biography,draft,snapshot,game.user,saved.fingerprint,row.publication);
  await publishDMExchange(actor,notes,saved.fingerprint,link);
}
export async function resumeManagerRound(id,{isDirty=()=>false}={}) {
  const pack=groupPack(true);
  if(groupBusy.has(id))throw new Error('This distribution is already sending in this window.');
  groupBusy.add(id);
  try {
    let round={id,...(await groupDocument(pack,id,'round')).data};
    for(let i=0;i<round.rows.length;i++) {
      const row=round.rows[i];
      if(round.cancellation)throw new Error('This distribution is closing or cancelled. Resume cancellation instead.');
      if(row.publishedAt)continue;
      if((await groupDocument(pack,id,'round')).data.revision!==round.revision)throw new Error('Distribution changed. Refresh before resuming.');
      try {
        await sendRoundRecipient(round,row,isDirty);
        row.publishedAt=new Date().toISOString();row.error=null;
      }catch(error){row.error=error.message;}
      const {id:roundId,...record}=round;
      round=await saveGroupDocument(pack,roundId,record,round.revision);
    }
    return round;
  }finally{groupBusy.delete(id);}
}
export async function cancelManagerRound(id,{isDirty=()=>false}={}) {
  const pack=groupPack(true);
  if(groupBusy.has(id))throw new Error('A distribution operation is already running.');
  groupBusy.add(id);
  try {
    let round={id,...(await groupDocument(pack,id,'round')).data};
    const persist=async()=>{const {id,...record}=round;round=await saveGroupDocument(pack,id,record,round.revision);};
    if(!round.cancellation) {
      const report=await trackManagerRound(id);
      if(report.rows.every(row=>['Applied','Cancelled'].includes(row.status)))throw new Error('No pending distribution to cancel.');
      round.cancellation={at:new Date().toISOString(),dm:game.user.id};await persist();
    }
    for(let i=0;i<round.rows.length;i++) {
      const row=round.rows[i];
      if(row.closedAs)continue;
      if((await groupDocument(pack,id,'round')).data.revision!==round.revision)throw new Error('Distribution changed. Refresh before resuming cancellation.');
      try {
        if(isDirty(row.uuid))throw new Error('Save or reload the unsaved DM draft before cancelling.');
        const {actor,data}=await roundActorData(row.uuid);
        const match=link=>groupLinkMatches(link,round,row);
        if(data.progression.history.some(tx=>match(tx.plan?.distributionRound)))row.closedAs='Applied';
        else if(data.synchronizationPending&&match(data.synchronizationPending.cancellation?.round)) {
          await resumeDMExchange(actor);row.closedAs='Cancelled';
        }else if(cancelledRoundRow(data,round,row)) {
          if(actorRoundLocked(actor,data))throw new Error('Cancellation recorded. Recover the character update lock in Maintenance.');
          row.closedAs='Cancelled';
        }else if(match(data.synchronizationPending?.distributionRound)) {
          throw new Error('Recover the interrupted publication in Character → Maintenance, then resume cancellation.');
        }else if(match(data.synchronization?.distributionRound)) {
          await cancelUnappliedDistribution(actor,savedRoundNotes(actor).saved.fingerprint);row.closedAs='Cancelled';
        }else if(row.publishedAt||actorRoundLocked(actor,data)||savedRoundNotes(actor).saved.sharedRevision===row.publication) {
          throw new Error('Could not verify this recipient. Review its current publication in Maintenance.');
        }else row.closedAs='Cancelled';
        row.error=null;
      }catch(error){row.error=error.message;}
      await persist();
    }
    return round;
  }finally{groupBusy.delete(id);}
}
export async function trackManagerRound(id) {
  const {data:round}=await groupDocument(groupPack(),id,'round');
  const rows=[];
  for(const row of round.rows) {
    if(row.closedAs){rows.push({...row,status:row.closedAs,detail:round.cancellation?.at??''});continue;}
    let status='Pending publication',detail=row.error??'';
    try {
      const {actor,data}=await roundActorData(row.uuid);
      const matches=link=>link?.id===id&&link.publication===row.publication;
      const applied=data.progression.history.find(tx=>matches(tx.plan?.distributionRound));
      if(applied){status='Applied';detail=applied.completedAt;}
      else if(cancelledRoundRow(data,{id},row)){status='Cancelled';detail=cancelledRoundRow(data,{id},row).at;}
      else if(round.cancellation){status='Cancellation pending';detail=row.error??'Resume cancellation.';}
      else if(matches(data.progression.active?.plan?.distributionRound)){status='Apply interrupted';detail='Open character to resume.';}
      else if(matches(data.synchronizationPending?.distributionRound)){status='Send interrupted';detail='Resume sending to complete publication.';}
      else if(matches(data.synchronization?.distributionRound)) {
        const {saved}=savedRoundNotes(actor);
        if(actorRoundLocked(actor,data)) {status='Needs review';detail='Recover the character’s pending operation in Maintenance.';}
        else {
          verifyDMExchange(actor);
          if(!hasOpenRoundDraft(saved.draft)) {
            status='Needs review';detail='This publication no longer has rewards or requests.';
          } else {
            status=hasRoundChoice(saved.draft)?'Request saved':'Awaiting player';
            detail=hasRoundChoice(saved.draft)?saved.updatedAt:row.publishedAt??'';
          }
        }
      } else if(row.publishedAt){status='Needs review';detail='Current dossier no longer refers to this distribution.';}
      else if(row.error)status='Blocked';
    }catch(error){status='Needs review';detail=error.message;}
    rows.push({...row,status,detail});
  }
  return {id,...round,rows};
}
