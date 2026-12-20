import { recordDMExchange, verifyDMExchange } from './dm-synchronization.mjs';
import { requireGM } from './gm-application.mjs';
import { readPlayerActor, projectedValues, validatePlayerDraft, trainingProgressionDraft } from './player-rules.mjs';
import { readReadableDistribution, submittedPlayerDraft, writeReadableDistribution } from './readable-notes.mjs';
import { checkNativeNotesSideEffects, ranges } from './distribution.mjs';
import { validateSeasonTraining, progressionMarkdown, seasonalCharacteristicChanges, defaultTraining } from './season-training.mjs';
import { characteristicRows } from './characteristics.mjs';
import { awardText, planAwards, reputationPath } from './awards.mjs';
import { managerState, dmDossiers } from './manager-state.mjs';
import { persistManagerState } from './dm-compendium.mjs';

import { downtimePlan, applyDowntimePlan, verifyDowntimePlan, sharedDowntimeActivities } from './downtime-dm.mjs';
import { publicDowntimeActivity } from './downtime-rules.mjs';
const transactionPath='flags.world.companionManager';
const inFlight=new Set();
export function transactionStore(actor) {
  const store=managerState(actor);
  if(!store)return {schema:1,active:null,history:[]};
  if(store.schema!==1||!Array.isArray(store.history))throw new Error('Unrecognized progression history. Update blocked.');
  return JSON.parse(JSON.stringify(store));
}
const savedField=(item,key)=>item._source?.system?.[key]??item.system?.[key];
const itemById=(actor,id)=>Array.from(actor.items).find(item=>(item.id??item._id)===id);
function progressionNotesFingerprint(html) {
  const {POINTS,WISHES}=ranges(html);
  return JSON.stringify([POINTS?.html??null,WISHES?.html??null]);
}
function clearedProgressionNotes(actor,tx,user) {
  const snapshot=readPlayerActor(actor,user,'gm');
  const {draft,downtimeChanges,fingerprint}=tx.plan;
  const cleared={amounts:{xp:0,tp:0,dp:0},entries:[],...(draft.seasons?{seasons:[],training:draft.training}:{}),...(draft.downtime?{downtime:{activities:downtimeChanges?sharedDowntimeActivities(downtimeChanges.after,downtimeChanges.archivedIds):draft.downtime.activities,requests:[]}}:{})};
  const revision=globalThis.crypto?.randomUUID?.()??foundry.utils.randomID(32);
  return {revision,notes:writeReadableDistribution(actor.system.background.biography,cleared,snapshot,user,fingerprint,revision)};
}
function verifyProgressionStats(actor,tx,user) {
  const {characteristics}=readPlayerActor(actor,user,'gm');
  for(const change of tx.plan.statChanges??[]) {
    const current=characteristics[change.key];
    if(current?.value!==(change.after.value??change.before.value)||current.checked!==change.after.checked||current.ticks!==change.after.ticks)throw new Error('Applied characteristics could not be verified. Resume the update.');
  }
}
async function finishPrivateCleanup(actor,tx,user) {
  requireGM();
  const html=actor.system.background.biography,current=ranges(html),target=ranges(tx.cleanupNotes);
  const isOriginal=progressionNotesFingerprint(html)===tx.plan.fingerprint;
  if(!isOriginal&&readReadableDistribution(html,readPlayerActor(actor,user,'gm')).revision!==tx.clearedRevision)throw new Error('Saved notes changed during cleanup. Reload the DM dossier.');
  for(const change of tx.plan.changes)for(const [key,value]of Object.entries(change.after))if(savedField(itemById(actor,change.id),key)!==value)throw new Error('Applied progression changed before cleanup recovery.');
  verifyProgressionStats(actor,tx,user);
  if(tx.plan.reputationChange&&(actor.system.background.reputation??null)!==tx.plan.reputationChange.after)throw new Error('Applied reputation could not be verified.');
  if(tx.plan.downtimeChanges)verifyDowntimePlan(actor,tx.plan.downtimeChanges);
  if(isOriginal){
    let next=html;
    for(const key of ['POINTS','WISHES'].sort((a,b)=>current[b].start-current[a].start))next=next.slice(0,current[key].start)+target[key].html+next.slice(current[key].end);
    checkNativeNotesSideEffects(actor);
    if(!await actor.update({'system.background.biography':next}))throw new Error('Request cleanup failed. Resume the update.');
  }
  const published=readReadableDistribution(actor.system.background.biography,readPlayerActor(actor,user,'gm'));
  if(published.revision!==tx.clearedRevision||published.draft.entries.length||(published.draft.seasons??[]).length||Object.values(published.draft.amounts).some(value=>value!==0)||(published.draft.downtime?.requests??[]).length)throw new Error('Final publication could not be verified. Resume the update.');
  if(tx.plan.downtimeChanges&&JSON.stringify(published.draft.downtime?.activities)!==JSON.stringify(sharedDowntimeActivities(tx.plan.downtimeChanges.after,tx.plan.downtimeChanges.archivedIds)))throw new Error('Published downtime does not match the DM dossier. Resume the update.');
  const completed={...tx,status:'complete',completedAt:new Date().toISOString()};delete completed.cleanupNotes;delete completed.statStage;delete completed.error;
  const store=transactionStore(actor);store.active=null;if(!store.history.some(entry=>entry.id===tx.id))store.history.push(completed);
  await recordDMExchange(actor,{clearRound:true});await persistManagerState(actor,store);return completed;
}
export function progressionPlan(actor,user=game.user,increase=[]) {
  requireGM(user);verifyDMExchange(actor);
  if(dmDossiers.get(actor.uuid)?.data.characteristicPending)throw new Error('Recover the interrupted characteristic update in Maintenance first.');
  if(dmDossiers.get(actor.uuid)?.data.downtimePending)throw new Error('Recover downtime publication in Maintenance first.');
  checkNativeNotesSideEffects(actor);
  const snapshot=readPlayerActor(actor,user,'gm');
  const saved=readReadableDistribution(actor.system.background.biography,snapshot);
  if(saved.origin!=='GM declaration')throw new Error('The DM must assign the budgets and save the distribution before applying it.');
  const draft=submittedPlayerDraft(saved.draft,snapshot);
  const balances=validatePlayerDraft(draft,snapshot),projected=projectedValues(draft,snapshot);
  const effective=trainingProgressionDraft(draft,snapshot);
  const styleMembers=new Set((snapshot.styles??[]).filter(style=>effective.entries.some(entry=>entry.itemId===style.id&&(entry.xp||entry.tp))).flatMap(style=>style.members));
  const award=planAwards(actor,snapshot,dmDossiers.get(actor.uuid)?.data.synchronization?.awards,projected);
  if((saved.awards?.length??0)!==award.rewards.length)throw new Error('Public awards differ from the private DM dossier. Reload or restore the dossier before applying.');
  validateSeasonTraining(draft,snapshot,{requireChoices:true});
  if(!award.rewards.length&&!draft.entries.some(entry=>entry.xp||entry.tp)&&!(draft.seasons??[]).some(reward=>reward.choice==='stat')&&!(draft.downtime?.requests.length))throw new Error('No XP, TP or characteristic tick allocation is saved.');
  // Verify and retain the complete activity collection, even in an XP/TP-only cycle.
  const downtimeChanges=draft.downtime?downtimePlan(actor,draft):null;
  const earned=seasonalCharacteristicChanges(draft,snapshot);
  for(const [key,count] of Object.entries(award.ticks)){
    const change=earned.find(entry=>entry.key===key);
    if(change)change.after.ticks+=count;
    else {const before=snapshot.characteristics[key];earned.push({key,before,after:{...before,ticks:before.ticks+count}});}
  }
  const afterSeason={...snapshot,characteristics:{...snapshot.characteristics,...Object.fromEntries(earned.map(change=>[change.key,change.after]))}};
  const statOptions=characteristicRows(afterSeason,draft.training??defaultTraining(snapshot),'table21').filter(row=>row.eligible);
  if(increase.some(key=>!statOptions.some(row=>row.key===key)))throw new Error('A selected characteristic can no longer be increased. Select the increases again.');
  const statChanges=[...new Set([...earned.map(change=>change.key),...increase])].map(key=>{
    const before=snapshot.characteristics[key],accumulated=afterSeason.characteristics[key];
    const spent=increase.includes(key)?statOptions.find(row=>row.key===key).cost:0;
    return {key,before,after:{...accumulated,value:before.value+(spent?1:0),ticks:accumulated.ticks-spent},spent};
  });
  if(statChanges.some(change=>change.after.ticks>1000000))throw new Error('A characteristic tick counter would exceed its limit.');
  const changes=[];
  for(const [id,next]of award.targets) {
    const item=itemById(actor,id),entry=effective.entries.find(entry=>entry.itemId===id);
    const before={hasExperience:savedField(item,'hasExperience')===true};
    const after={hasExperience:styleMembers.has(id)||entry&&(entry.xp||entry.tp)?false:before.hasExperience};
    if(item.type==='skill') {
      before.gainedChance=savedField(item,'gainedChance');
      after.gainedChance=next.raw-savedField(item,'baseChance');
      if(!Number.isSafeInteger(after.gainedChance)||after.gainedChance<0)throw new Error(`${item.name}: invalid acquired skill value.`);
    } else {before.chance=savedField(item,'chance');after.chance=next.raw;}
    if(Object.keys(before).some(key=>before[key]!==after[key]))changes.push({id,type:item.type,name:item.name,before,after,rawAfter:next.raw,...(styleMembers.has(id)||award.styleTargets.has(id)||snapshot.styles?.some(style=>style.id===id)?{baseBefore:savedField(item,'baseChance'),fullAfter:next.full}: {})});
  }
  const styleChecks=[...styleMembers].map(id=>({id,baseBefore:savedField(itemById(actor,id),'baseChance'),fullAfter:award.targets.get(id).full,rawAfter:award.targets.get(id).raw}));
  const summaryDraft=downtimeChanges?{...draft,downtime:{...draft.downtime,activities:downtimeChanges.after.map(publicDowntimeActivity)}}:draft;
  const distributionRound=dmDossiers.get(actor.uuid)?.data.synchronization?.distributionRound??null;
  return {actorUuid:actor.uuid,revision:saved.revision,fingerprint:saved.fingerprint,draft,balances,changes,styleChecks,statChanges,statOptions,downtimeChanges,distributionRound,rewards:award.rewards,reputationChange:award.reputationChange,markdownSummary:progressionMarkdown(summaryDraft,snapshot,statChanges,downtimeChanges?.conversions??[],award.rewards.map(awardText),distributionRound?.name)};
}
async function storeTransaction(actor,store) {
  requireGM();checkNativeNotesSideEffects(actor);
  if(actor.flags?.world?.companionManager?.schema===2)return persistManagerState(actor,store);
  const result=await actor.update({[transactionPath]:store});
  if(!result)throw new Error('Progression history could not be saved.');
}
export async function applyProgression(actor,user=game.user,expectedFingerprint=null,{increase=[],expectedStats=null,expectedAwards=null}={}) {
  requireGM(user);
  if(inFlight.has(actor.uuid))throw new Error('This character is already being updated in this browser.');
  inFlight.add(actor.uuid);
  let tx;
  try {
    let store=transactionStore(actor);
    tx=store.active;
    if(tx?.cleanupNotes)return await finishPrivateCleanup(actor,tx,user);
    if(!tx) {
      const plan=progressionPlan(actor,user,increase);
      if(expectedFingerprint!==null&&plan.fingerprint!==expectedFingerprint)throw new Error('The distribution changed after confirmation. Reload and review it before applying.');
      if(expectedStats&&JSON.stringify(plan.statChanges)!==JSON.stringify(expectedStats))throw new Error('Characteristics changed after confirmation. Review the distribution again.');
      if(expectedAwards&&JSON.stringify([plan.rewards,plan.reputationChange])!==JSON.stringify(expectedAwards))throw new Error('Awards changed after confirmation. Review the distribution again.');
      tx={id:globalThis.crypto?.randomUUID?.()??foundry.utils.randomID(32),status:'started',startedAt:new Date().toISOString(),userId:user.id,plan};
      store.active=tx;await storeTransaction(actor,store);
    }
    if(expectedFingerprint!==null&&tx.plan?.fingerprint!==expectedFingerprint)throw new Error('The transaction changed after confirmation. Review it before resuming.');
    if(tx.plan?.actorUuid!==actor.uuid||!Array.isArray(tx.plan.changes))throw new Error('Invalid pending transaction. Ask the DM to inspect the history or restore the backup.');
    if(actor.flags?.world?.companionManager?.schema===2&&!actor.flags.world.companionManager.active)await storeTransaction(actor,transactionStore(actor));
    const fence=()=>{
      requireGM();
      if(transactionStore(actor).active?.id!==tx.id)throw new Error('Another DM changed the transaction. Update stopped.');
      if(progressionNotesFingerprint(actor.system.background.biography)!==tx.plan.fingerprint)throw new Error('The saved request changed during the update. Notes and points were preserved.');
    };
    fence();
    // Absolute targets make retries idempotent. A native rune update may already
    // have changed its companion; each field can be in its recorded before/after state.
    if(!tx.statStage)for(const change of tx.plan.changes) {
      fence();
      const item=itemById(actor,change.id);
      if(!item||item.type!==change.type)throw new Error(`${change.name}: item missing or replaced.`);
      if(change.baseBefore!==undefined&&savedField(item,'baseChance')!==change.baseBefore)throw new Error(`${change.name}: base chance changed during the combat style update.`);
      const patch={_id:change.id};
      for(const [key,value]of Object.entries(change.after)) {
        const current=savedField(item,key);
        if(current!==change.before[key]&&current!==value)throw new Error(`${change.name}: ${key} changed outside this transaction. Update stopped.`);
        if(current!==value)patch[`system.${key}`]=value;
      }
      if(Object.keys(patch).length>1)await actor.updateEmbeddedDocuments('Item',[patch]);
      // Never batch multiple runes: RQG 6.1.1 resolves opposing runes per update.
    }
    fence();
    for(const change of tx.plan.changes)for(const [key,value]of Object.entries(change.after))if(savedField(itemById(actor,change.id),key)!==value)throw new Error(`${change.name}: updated values could not be verified.`);
    if(!tx.statStage){
      for(const change of tx.plan.changes)if(change.fullAfter!==undefined&&itemById(actor,change.id).system.chance!==change.fullAfter)throw new Error(`${change.name}: full combat style value could not be verified. Points and wishes are retained.`);
      for(const check of tx.plan.styleChecks??[]) {
        const item=itemById(actor,check.id);
        if(!item||savedField(item,'baseChance')!==check.baseBefore||savedField(item,'baseChance')+savedField(item,'gainedChance')!==check.rawAfter||item.system.chance!==check.fullAfter||savedField(item,'hasExperience')===true)throw new Error('Combat style members could not all be verified. Points and wishes are retained.');
      }
      if(tx.plan.statChanges?.some(change=>change.spent)) {
        // DEX and skill category modifiers can alter the old preview after the native write.
        // Prepare the cleared exchange against the original preview before touching stats.
        tx.statStage=clearedProgressionNotes(actor,tx,user);
        store=transactionStore(actor);store.active=tx;await storeTransaction(actor,store);
      }
    }
    const statChanges=tx.plan.statChanges??[];
    if(statChanges.length){
      const {characteristics}=readPlayerActor(actor,user,'gm'),patch={};
      const nextStore=transactionStore(actor);nextStore.statTicks??={};
      for(const change of statChanges) {
        const current=characteristics[change.key],value=change.after.value??change.before.value;
        if(!current||![change.before.value,value].includes(current.value)||current.checked!==change.after.checked||![change.before.ticks,change.after.ticks].includes(current.ticks))throw new Error('A characteristic or tick counter changed outside this transaction.');
        if(current.value!==value)patch[`system.characteristics.${change.key}.value`]=value;
        nextStore.statTicks[change.key]=change.after.ticks;
      }
      const privateManager=actor.flags?.world?.companionManager?.schema===2;
      checkNativeNotesSideEffects(actor);
      if(privateManager){
        if(Object.keys(patch).length&&!await actor.update(patch))throw new Error('Characteristic update failed. Resume the update.');
        fence();
        const actual=readPlayerActor(actor,user,'gm').characteristics;
        if(statChanges.some(change=>actual[change.key]?.value!==(change.after.value??change.before.value)||actual[change.key]?.checked!==change.after.checked))throw new Error('Characteristic values could not be verified. Resume the update.');
        await persistManagerState(actor,nextStore);
      } else if(!await actor.update({...patch,[transactionPath]:nextStore}))throw new Error('Characteristic update failed. Resume the update.');
      verifyProgressionStats(actor,tx,user);
    }
    fence();
    if(tx.plan.reputationChange){
      const {before,after}=tx.plan.reputationChange,current=actor.system.background.reputation??null;
      if(current!==before&&current!==after)throw new Error('Reputation changed outside the recorded update.');
      if(current!==after){
        checkNativeNotesSideEffects(actor);
        if(!await actor.update({[reputationPath]:after})||actor.system.background.reputation!==after)throw new Error('Reputation could not be verified. Resume the update.');
      }
      fence();
    }
    if(tx.plan.downtimeChanges){await applyDowntimePlan(actor,tx.plan.downtimeChanges);verifyDowntimePlan(actor,tx.plan.downtimeChanges);fence();}
    store=transactionStore(actor);tx.status='verified';tx.verifiedAt=new Date().toISOString();delete tx.error;store.active=tx;await storeTransaction(actor,store);
    fence();
    const {revision,notes:next}=tx.statStage??clearedProgressionNotes(actor,tx,user);
    if(actor.flags?.world?.companionManager?.schema===2) {
      tx.clearedRevision=revision;tx.cleanupNotes=next;tx.status='cleanup-ready';store=transactionStore(actor);store.active=tx;
      await storeTransaction(actor,store);return await finishPrivateCleanup(actor,tx,user);
    }
    tx.status='complete';tx.completedAt=new Date().toISOString();tx.clearedRevision=revision;delete tx.statStage;
    store=transactionStore(actor);store.active=null;store.history.push(tx);
    checkNativeNotesSideEffects(actor);
    // Keep the private active transaction until shared cleanup succeeds. If the
    // final private save fails, a retry recognizes the cleared revision below.
    const cleaned=await actor.update({'system.background.biography':next,...(actor.flags?.world?.companionManager?.schema===2?{}:{[transactionPath]:store})});
    if(!cleaned)throw new Error('Values are updated, but request cleanup failed. Resume the update to finish; do not apply gains manually again.');
    if(actor.flags?.world?.companionManager?.schema===2)await persistManagerState(actor,store);
    const check=readReadableDistribution(actor.system.background.biography,readPlayerActor(actor,user,'gm'));
    if(check.revision!==revision||check.draft.entries.length||(check.draft.seasons??[]).length||Object.values(check.draft.amounts).some(value=>value!==0)||transactionStore(actor).active)throw new Error('Final cleanup could not be verified. Check the history before continuing.');
    return tx;
  } catch(error) {
    if(tx&&transactionStore(actor).active?.id===tx.id) {
      const store=transactionStore(actor);store.active.status='needs-recovery';store.active.error=error.message;
      try{await storeTransaction(actor,store);}catch{/* Existing active transaction still blocks a fresh apply. */}
    }
    throw error;
  } finally {inFlight.delete(actor.uuid);}
}
