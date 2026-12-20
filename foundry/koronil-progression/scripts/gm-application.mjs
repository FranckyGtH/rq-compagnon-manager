import { attachTeamManager } from './team-application.mjs';
import { listManagerGroups, saveRoundDraft } from './team-rounds.mjs';
import { awardText, planAwards } from './awards.mjs';
import { cancelUnappliedDistribution } from './team-rounds.mjs';
import { attachReferenceManager } from './reference-application.mjs';
import { saveCharacterReference } from './actor-reference.mjs';
import { resumeDMExchange } from './dm-synchronization.mjs';
import { privateDowntime, publishDowntimeActivity, resumeDowntimePublication, trainingConversionPlan, convertTrainingDP, archiveClosedDowntime } from './downtime-dm.mjs';
import { downtimeStatuses, convertedTrainingDP } from './downtime-rules.mjs';
import { PlayerProgressionApplication } from './player-application.mjs';
import { listActors, escapeHTML } from './core.mjs';
import { progressionPlan, transactionStore, applyProgression } from './apply-progression.mjs';
import { readPlayerActor } from './player-rules.mjs';
import { readReadableDistribution } from './readable-notes.mjs';
import { checkNativeNotesSideEffects, canSaveNotes } from './distribution.mjs';
import { appendExportHistory, progressionMarkdown, availableAmounts, trainingStats } from './season-training.mjs';
import { characteristicRows, characteristicPlan, applyCharacteristics, resumeCharacteristics } from './characteristics.mjs';
import { dmDossiers } from './manager-state.mjs';
import { dmPackId, initializeDMPack, checkDMPack, loadDMDossier, migrateDMDossier, saveDMDossier, recoverDMDossier } from './dm-compendium.mjs';

export function requireGM(user=game.user) {
  if(user?.isGM!==true)throw new Error('This interface is restricted to the GM.');
}
export async function exportGMCharacter(actor,user=game.user,phase='Before application') {
  requireGM(user);
  if(!actor||actor.type!=='character'||actor.isToken||actor.isEmbedded||actor.inCompendium)throw new Error('Select a world character before exporting.');
  if(typeof actor.toObject!=='function'||typeof foundry.utils?.saveDataToFile!=='function')throw new Error('JSON export is unavailable for this character.');
  if(!['Before application','After application'].includes(phase))throw new Error('Invalid export phase.');
  if(actor?.flags?.world?.companionManager?.schema===2) {
    await loadDMDossier(actor);checkDMPack(game.packs.get(dmPackId),{write:true});
    const at=new Date().toISOString(),timestamp=at.replaceAll('-','').replaceAll(':','').replace('.',''),name=String(actor.name).normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80)||'character';
    const filename=`Compagnon-DM-${name}-${actor.id}-${timestamp}.json`,cached=dmDossiers.get(actor.uuid);
    const exports=[...cached.data.exports,{phase,at,filename,dm:user.name??user.id}].slice(-5);
    const dossier=JSON.parse(JSON.stringify(cached.document.toObject(true)));
    dossier.flags.world.companionManagerDM.exports=exports;
    const exportPage=dossier.pages?.find(page=>page.name==='Export history');
    if(exportPage)exportPage.text.content=`<h2>Latest five backup requests</h2>${exports.map(entry=>`<p>${escapeHTML(entry.phase)}<br>${escapeHTML(entry.at)}<br>${escapeHTML(entry.filename)}<br>DM: ${escapeHTML(entry.dm)}</p>`).join('')}`;
    const bundle={format:'CompagnonManagerDMBackup',schema:1,createdAt:at,worldId:game.world?.id,foundryVersion:game.version,systemVersion:game.system.version,actor:actor.toObject(true),compendium:{id:dmPackId,ownership:game.packs.get(dmPackId).ownership},dossier};
    await foundry.utils.saveDataToFile(JSON.stringify(bundle,null,2),'application/json',filename);
    try{await saveDMDossier(actor,{exports});}catch(error){throw new Error(`Backup requested: ${filename}. Private export log failed: ${error.message}`);}
    try{await saveCharacterReference(actor,'DM export');}catch(error){ui.notifications.warn('JSON backup requested; the existing compendium reference was preserved: '+error.message);}
    return filename;
  }
  if(!actor||actor.type!=='character'||actor.isToken||actor.isEmbedded||actor.inCompendium)throw new Error('Select a world character before exporting.');
  if(typeof actor.toObject!=='function'||typeof foundry.utils?.saveDataToFile!=='function')throw new Error('JSON export is unavailable for this character.');
  if(!['Before application','After application'].includes(phase))throw new Error('Invalid export phase.');
  if(!canSaveNotes(actor,user,'gm')||typeof actor.system?.background?.biography!=='string')throw new Error('Export history cannot be saved to this character.');
  checkNativeNotesSideEffects(actor);
  const data=JSON.parse(JSON.stringify(actor.toObject(true)));
  data._stats??={};
  data._stats.exportSource={worldId:game.world?.id,uuid:actor.uuid,coreVersion:game.version,systemId:game.system.id,systemVersion:game.system.version};
  const at=new Date().toISOString();
  const timestamp=at.replaceAll('-','').replaceAll(':','').replace('.','');
  const name=String(actor.name).normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80)||'character';
  const filename=`fvtt-Actor-${name}-${actor.id}-${timestamp}.json`;
  const entry=`<p><strong>${escapeHTML(phase)}</strong><br>Export requested (UTC): ${escapeHTML(at)}<br>File: ${escapeHTML(filename)}<br>DM: ${escapeHTML(user.name??user.id)}</p>`;
  const append=html=>appendExportHistory(html,entry);
  // Include this reference in the downloaded snapshot too. The browser controls
  // the final download; record a request, never claim a verified local save.
  data.system.background.biography=append(data.system.background.biography);
  await foundry.utils.saveDataToFile(JSON.stringify(data,null,2),'application/json',filename);
  try {
    requireGM(user);requireGM();checkNativeNotesSideEffects(actor);
    const next=append(actor.system.background.biography);
    const saved=await actor.update({'system.background.biography':next});
    if(!saved||actor.system.background.biography!==next)throw new Error('Notes update could not be verified.');
  } catch(error) {throw new Error(`Export requested: ${filename}. Its reference could not be recorded in the notes: ${error.message}`);}
  return filename;
}
export class GMProgressionApplication extends PlayerProgressionApplication {
  constructor(options={}) {
    requireGM();
    super({...options,role:'gm'});
    this.exportAfter=false;
    this.lastExports=new Map();
    this.screen='summary';
    this.awardDrafts=new Map();
  }
  get title() { return 'RQ compagnon Manager DM · v0.18.17'; }
  loadState(snapshot) {
    requireGM();
    const active=transactionStore(game.actors.get(snapshot.id)).active;
    if(active?.statStage){
      this.states.set(snapshot.id,{draft:structuredClone(active.plan.draft),fingerprint:active.plan.fingerprint,present:true,origin:'GM declaration',dirty:false,error:null});
      return;
    }
    super.loadState(snapshot);
  }
  async _prepareContext(options) {
    requireGM();
    this.dossierError=null;
    let candidates=listActors(game.actors,game.user,'gm');
    let groups=[];
    try {groups=await listManagerGroups();}catch {/* Character tools remain available without a groups index. */}
    this.characterTeams=groups.filter(group=>group.kind==='team').sort((a,b)=>a.name.localeCompare(b.name));
    const openDrafts=groups.filter(group=>group.kind==='draft'&&!group.publishedAs&&!groups.some(round=>round.kind==='round'&&round.sourceDraft===group.id));
    if(this.roundDraft===undefined&&openDrafts.length===1&&!this.roundName)this.loadRoundDraft(openDrafts[0]);
    this.distributionNames=new Map(groups.filter(group=>group.kind==='round').map(group=>[group.id,group.name]));
    const team=this.characterTeams.find(team=>team.id===this.characterTeamId);
    if(team)candidates=candidates.filter(row=>team.members.some(member=>member.uuid===game.actors.get(row.id)?.uuid));
    if(!candidates.some(row=>row.id===this.actorId))this.actorId=candidates[0]?.id??null;
    const actor=game.actors.get(candidates.some(row=>row.id===this.actorId)?this.actorId:candidates[0]?.id);
    if(actor?.flags?.world?.companionManager?.schema===2)try{await loadDMDossier(actor);}catch(error){dmDossiers.delete(actor.uuid);this.dossierError=error.message;}
    if(!candidates.length){const context=await super._prepareContext(options);this.actorId=null;return {...context,actors:[],snapshot:null};}
    return {...await super._prepareContext(options),actors:candidates};
  }
  loadRoundDraft(draft){
    for(const uuid of Object.keys(this.roundDraft?.awards??{}))this.awardDrafts.delete(uuid);
    this.roundDraft=draft;this.roundCreateOpen=true;this.roundTeamId=draft.teamId;this.roundName=draft.name;
    this.roundAmounts=draft.amounts;this.roundSeasonList=draft.seasonList;this.roundExceptions=draft.exceptions;
    for(const [uuid,awards] of Object.entries(draft.awards??{}))this.awardDrafts.set(uuid,awards);
  }
  hasRoundDraftFor(actor){
    return this.characterTeams?.find(team=>team.id===this.roundDraft?.teamId)?.members.some(member=>member.uuid===actor.uuid)===true&&!this.roundDraft.exceptions?.[actor.uuid]?.excluded;
  }
  async _renderHTML(context) {
    requireGM();
    this.reviewedStatChanges=null;
    this.reviewedRewards=null;
    const root=await super._renderHTML(context);
    root.querySelector('.kp-manager-title').textContent=this.title;
    root.querySelector('.kp-intro p').textContent='Review player requests or prepare a distribution';
    root.querySelector('.kp-badge').textContent='GM · Preparation';
    root.querySelector('footer').textContent='v0.18.17 · Publish team rewards together; review and apply each character separately.';
    const selection=root.querySelector('.kp-selection');
    const filter=document.createElement('label');
    filter.innerHTML=`Team<select data-character-team><option value="">All characters</option>${(this.characterTeams??[]).map(team=>`<option value="${escapeHTML(team.id)}">${escapeHTML(team.name)}</option>`).join('')}</select>`;
    const teamSelect=filter.querySelector('select');teamSelect.value=this.characterTeamId??'';
    selection.prepend(filter);
    teamSelect.onchange=()=>{
      if(this.downtimeEditor?.dirty){teamSelect.value=this.characterTeamId??'';ui.notifications.warn('Save or close the private downtime editor first.');return;}
      this.characterTeamId=teamSelect.value;this.filters.category='';void this.refresh();
    };
    const save=root.querySelector('[data-save]');
    if(save)save.textContent='Save changes';
    const reload=root.querySelector('[data-reload]');
    if(reload)reload.textContent='Load saved request (discard draft)';
    const button=document.createElement('button');
    button.type='button';button.dataset.export='';button.textContent='Export DM backup (JSON)';
    button.disabled=!context.snapshot;
    button.title='Back up the saved character, including its saved request notes. Unsaved changes in this window are not included.';
    root.querySelector('.kp-selection').append(button);
    button.addEventListener('click',async()=>{
      button.disabled=true;
      try {
        requireGM();
        const actor=game.actors.get(this.actorId);
        if(!listActors(game.actors,game.user,'gm').some(candidate=>candidate.id===actor?.id))throw new Error('This character is no longer accessible.');
        if(!this.dossierReady||actor.flags?.world?.companionManager?.schema!==2)throw new Error('Initialize / migrate the character dossier in Maintenance first.');
        const filename=await exportGMCharacter(actor,game.user);
        this.lastExports.set(actor.uuid,{filename,at:new Date().toISOString()});
        ui.notifications.info(`JSON export requested for ${actor.name}. Check your browser downloads.`);
      } catch(error) {ui.notifications.error(error.message);}
      finally {button.disabled=!this.actorId||game.user?.isGM!==true;}
    });
    if(context.snapshot) {
      const actor=game.actors.get(context.snapshot.id),active=transactionStore(actor).active;
      if(this.states.get(actor.id)?.error){const panel=root.querySelector('.kp-player-panel');const nav=document.createElement('div');nav.className='kp-screen-nav';nav.innerHTML='<button type="button" data-screen-tab="summary">Summary</button>';panel.prepend(nav);this.screen='summary';this.managerMode='maintenance';}
      this.attachCharacteristics(root,actor,context.snapshot);
      this.attachManagerMaintenance(root,actor);
      this.attachAwards(root,actor,context.snapshot);
      const actions=document.createElement('div');actions.className='kp-dm-update';
      actions.innerHTML=`<button type="button" data-apply>${active?'Resume interrupted update':'Apply progression to sheet'}</button><label><input type="checkbox" data-export-after ${this.exportAfter?'checked':''}> Export after update</label><p data-apply-status></p>`;
      const summary=root.querySelector('[data-screen=summary]');
      const options=document.createElement('details');
      options.innerHTML='<summary>Backup and distribution options</summary>';
      const reloadHome=reload?.parentElement;
      options.append(button,actions.querySelector('[data-export-after]').closest('label'));
      const cancel=summary.querySelector('[data-cancel-character-round]');
      if(cancel)options.append(cancel);
      actions.append(options);
      const validation=document.createElement('section');validation.className='kp-validation';
      summary.prepend(validation,actions);
      let reviewed=null,increase=[];
      const reviewSignature=plan=>JSON.stringify([plan.fingerprint,plan.balances,plan.changes,plan.styleChecks,plan.statChanges,plan.reputationChange,plan.downtimeChanges?.before,plan.downtimeChanges?.changes]);
      const refreshReview=()=>{
        const state=this.states.get(actor.id),snapshot=readPlayerActor(actor,game.user,'gm');
        const pending=transactionStore(actor).active;
        const esc=escapeHTML,heading='<h3>Validation — saved requests</h3>';
        reviewed=null;this.reviewedStatChanges=null;this.reviewedRewards=null;actions.querySelector('[data-apply]').disabled=true;
        if(!this.dossierReady||state?.error){validation.innerHTML=heading+'<p>Repair or initialize the dossier in Maintenance.</p>';return;}
        const draft=pending?.plan?.draft??state.draft;
        const rowNames=new Map(snapshot.rows.map(row=>[row.id,row.name]));
        let plan=pending?.plan??null,error='';
        if(state.dirty)error='Save or reload the draft before applying. The preview below contains your unsaved edits.';
        else if(this.downtimeEditor?.dirty)error='Save the private downtime editor before applying.';
        else try{
          if(!plan){
            plan=progressionPlan(actor);
            increase=increase.filter(key=>plan.statOptions.some(row=>row.key===key));
            if(increase.length)plan=progressionPlan(actor,game.user,increase);
          }
        }catch(reason){error=reason.message;}
        const selected=draft.entries.filter(entry=>entry.xp||entry.tp);
        const amounts=availableAmounts(draft);
        const used=plan?.balances.used??{xp:selected.reduce((n,e)=>n+e.xp,0),tp:selected.reduce((n,e)=>n+e.tp,0),dp:(draft.downtime?.requests??[]).reduce((n,e)=>n+e.dp,0)};
        const items=selected.map(entry=>`<li>${esc(entry.name)} · ${entry.xp} XP / ${entry.tp} TP · ${entry.direction==='subtract'?'Decrease':'Increase'}</li>`);
        const effects=(plan?.changes??[]).map(change=>{
          const row=snapshot.rows.find(item=>item.id===change.id);
          const before=change.type==='skill'&&Number.isFinite(row?.base)?row.base+change.before.gainedChance:change.before.chance;
          const full=change.fullAfter??(change.type==='skill'&&Number.isFinite(row?.categoryBonus)?change.rawAfter+row.categoryBonus:null);
          return `<li>${esc(rowNames.get(change.id)??change.name)} · ${esc(before??'—')}% → ${esc(change.rawAfter)}%${full===null?'':` raw · ${esc(full)}% full after`}${change.before.hasExperience&&!change.after.hasExperience?' · clears Exp. Tick':''}</li>`;
        });
        const seasons=(draft.seasons??[]).map(reward=>`<li>${esc(reward.season)} · ${esc(reward.choice==='tp'?'2 TP':reward.choice==='stat'?'1 tick → '+trainingStats[reward.stat]:'Choice pending')}</li>`);
        const awards=(plan?.rewards??[]).map(reward=>`<li>${esc(awardText(reward))}${reward.name==='Reputation'?` · ${plan.reputationChange.before??0}% → ${plan.reputationChange.after}%`:''}</li>`);
        const ticks=(plan?.statChanges??[]).map(change=>{
          const earned=change.after.ticks-change.before.ticks+change.spent;
          return `<li>${esc(trainingStats[change.key]??change.key)} · ${change.before.ticks} → ${change.after.ticks} ticks${earned>0?` (+${earned} from rewards)`:''}${change.spent?` · ${change.before.value} → ${change.after.value} (+1, spends ${change.spent})`:''}</li>`;
        });
        const statChoices=!pending&&!error&&plan?.statOptions.length?`<fieldset><legend>Spend characteristic ticks</legend><p>Available ticks include the saved balance, DM tick awards and seasonal stat ticks from this distribution. Choose any increases to apply with the distribution. Derived skill modifiers may change.</p>${plan.statOptions.map(row=>`<label class="kp-stat-choice"><input type="checkbox" data-review-increase="${row.key}" ${increase.includes(row.key)?'checked':''}> ${row.label} ${row.value} → ${row.value+1} · ${row.cost} of ${row.ticks} ticks</label>`).join('')}</fieldset>`:'';
        const downtime=(draft.downtime?.requests??[]).map(request=>{
          const activity=plan?.downtimeChanges?.after.find(row=>row.id===request.id),status=activity?.status??draft.downtime.activities.find(row=>row.id===request.id)?.status??'open';
          return `<li><strong>${esc(request.title)}</strong> · ${request.dp} DP · ${esc(downtimeStatuses[status])}${request.trainingSkill?' · Training: '+esc(request.trainingSkill.name):''}<br>${esc(request.description)}</li>`;
        });
        const list=(name,rows)=>`<h4>${name}</h4>${rows.length?'<ul>'+rows.join('')+'</ul>':'<p>None.</p>'}`;
        validation.innerHTML=heading+(error?`<p class="kp-help">${esc(error)}</p>`:'')+`<table><thead><tr><th>Resource</th><th>Available</th><th>Allocated</th><th>Remaining</th></tr></thead><tbody>${['xp','tp','dp'].map(key=>`<tr><th>${key.toUpperCase()}</th><td>${esc(amounts[key]??'—')}</td><td>${esc(used[key])}</td><td>${esc(amounts[key]==null?'—':amounts[key]-used[key])}</td></tr>`).join('')}</tbody></table>`+list('Skill, rune and passion choices',items)+list('Changes to sheet',effects)+list('Seasonal rewards',seasons)+statChoices+list('Characteristic changes',ticks)+list('Downtime requests',downtime);
        if(awards.length)validation.insertAdjacentHTML('beforeend',list('DM awards',awards));
        if(plan&&!error){
          reviewed=reviewSignature(plan);this.reviewedStatChanges=plan.statChanges;this.reviewedRewards=plan.rewards;
          actions.querySelector('[data-apply]').disabled=false;
        }
      };
      validation.addEventListener('change',event=>{
        const key=event.target.dataset.reviewIncrease;
        if(!key)return;
        increase=[...validation.querySelectorAll('[data-review-increase]:checked')].map(input=>input.dataset.reviewIncrease);
        this.updateMarkdownSummary?.();
        validation.querySelector(`[data-review-increase="${key}"]`)?.focus();
      });
      const updateActions=()=>{
        const state=this.states.get(actor.id),beingReviewed=this.screen==='summary';
        const controls=root.querySelector('[data-save-actions]');
      if(controls)controls.hidden=beingReviewed&&!state?.dirty||this.screen==='awards'&&Boolean(root.querySelector('[data-save-awards-to-draft]'));
        if(reload){
          if(beingReviewed)options.append(reload);
          else if(reloadHome)reloadHome.append(reload);
          reload.hidden=beingReviewed&&!state?.dirty;
        }
        actions.querySelector('[data-apply]').hidden=Boolean(state?.dirty)||Boolean(this.downtimeEditor?.dirty);
        if(beingReviewed)refreshReview();
      };
      for(const tab of root.querySelectorAll('[data-screen-tab]'))tab.addEventListener('click',updateActions);
      const updateMarkdown=this.updateMarkdownSummary;
      this.updateMarkdownSummary=()=>{updateActions();updateMarkdown?.();};
      this.updateMarkdownSummary();
      actions.querySelector('[data-export-after]').addEventListener('change',event=>{this.exportAfter=event.target.checked;});
      actions.querySelector('[data-apply]').addEventListener('click',async()=>{
        const controls=[...root.querySelectorAll('input,select,button')],disabled=controls.map(control=>control.disabled);
        controls.forEach(control=>{control.disabled=true;});
        try {
          requireGM();
          if(!this.dossierReady||actor.flags?.world?.companionManager?.schema!==2)throw new Error('Initialize / migrate the character dossier in Maintenance first.');
          const state=this.states.get(actor.id),pending=transactionStore(actor).active;
          if(this.downtimeEditor?.dirty)throw new Error('Save private downtime details first.');
          if(state.dirty)throw new Error('Save the distribution, or reload the saved request, before applying progression.');
          const plan=pending?.plan??progressionPlan(actor,game.user,increase);
          const signature=reviewSignature(plan);
          if(reviewed!==signature)throw new Error('The saved choices changed. Reload the request and review Summary again.');
          const lastExport=this.lastExports.get(actor.uuid);
          const confirmed=await foundry.applications.api.DialogV2.confirm({
            window:{title:pending?'Resume character update':'Apply character progression'},
            content:`<p><strong>Have you exported a backup of ${escapeHTML(actor.name)} before this update?</strong></p><p>${lastExport?`Last export requested in this window: ${escapeHTML(lastExport.filename)}. Check that the file was downloaded.`:'No export has been requested in this window. Cancel and use Export character (JSON) if needed.'}</p><p>${plan.changes.length} entries to update. Allocated: XP ${plan.balances.used.xp}, TP ${plan.balances.used.tp}, DP ${plan.balances.used.dp}.</p>${(plan.statChanges??[]).filter(change=>change.spent).map(change=>`<p>${trainingStats[change.key]} ${change.before.value} → ${change.after.value} · spends ${change.spent} ticks · ${change.after.ticks} left.</p>`).join('')}<p><strong>Unused points: XP ${plan.balances.remaining.xp}, TP ${plan.balances.remaining.tp}, DP ${plan.balances.remaining.dp}.</strong> All three budgets will be reset to zero after success. Downtime investments will be retained in the activity history.</p><p>The saved wishes and seasonal rewards will be cleared only after verification. ${this.exportAfter?'A timestamped export will be requested after success.':''}</p>`,
            yes:{label:pending?'Resume update':'Apply update',icon:'fas fa-check'},
            no:{label:'Cancel',icon:'fas fa-times',default:true}
          });
          if(confirmed!==true)return;
          const current=transactionStore(actor).active?.plan??progressionPlan(actor,game.user,increase);
          if(reviewSignature(current)!==signature)throw new Error('The saved choices changed during confirmation. Review Summary again.');
          await applyProgression(actor,game.user,plan.fingerprint,{increase:plan.statChanges?.filter(change=>change.spent).map(change=>change.key),expectedStats:plan.statChanges,expectedAwards:[plan.rewards,plan.reputationChange]});
          ui.notifications.info('Progression and downtime applied and verified. All activities saved in the DM compendium. Points and wishes cleared.');
          this.loadState(readPlayerActor(actor,game.user,'gm'));
          if(this.exportAfter) {
            try{const filename=await exportGMCharacter(actor,game.user,'After application');this.lastExports.set(actor.uuid,{filename,at:new Date().toISOString()});ui.notifications.info('Post-update export requested. Check your browser downloads.');}
            catch(error){ui.notifications.error(`Update completed; post-update export failed: ${error.message}. Use Export character (JSON).`);}
          }
          await this.refresh();
        } catch(error) {
          ui.notifications.error(error.message);
          actions.querySelector('[data-apply-status]').textContent=error.message;
          if(transactionStore(actor).active)actions.querySelector('[data-apply]').textContent='Resume interrupted update';
        } finally {controls.forEach((control,index)=>{control.disabled=disabled[index];});updateActions();}
      });
    }
    await attachTeamManager(this,root);
    return root;
  }
  attachAwards(root,actor,snapshot){
    if(this.states.get(actor.id)?.error)return;
    const panel=root.querySelector('.kp-player-panel'),nav=panel.querySelector('.kp-screen-nav'),esc=escapeHTML;
    const section=document.createElement('section');section.className='kp-screen';section.dataset.screen='awards';
    panel.insertBefore(section,panel.querySelector('[data-state]'));
    const tab=document.createElement('button');tab.type='button';tab.textContent='Awards';tab.dataset.screenTab='awards';
    nav.querySelector('[data-screen-tab=training]').after(tab);
    const linked=this.hasRoundDraftFor(actor);
    const draft=this.awardDrafts.get(actor.uuid)??dmDossiers.get(actor.uuid)?.data.synchronization?.awards,published=this.states.get(actor.id)?.awards??[];
    section.innerHTML=`<h3>Awards</h3><p>Prepare rewards for this character. Use Save changes to publish them with an individual distribution, or preview a team distribution to include them.</p><fieldset><legend>Tick awards</legend><div class="kp-training-settings">${Object.entries(trainingStats).map(([key,label])=>`<label>${label}<input type="number" min="1" step="1" data-award-stat="${key}" value="${draft?.ticks?.[key]??''}"></label>`).join('')}</div></fieldset><label>Reputation change (percentage points)<input type="number" step="1" data-award-reputation value="${draft?.reputation||''}"></label><p>Current reputation: ${esc(actor.system.background.reputation??0)}%</p><fieldset><legend>Free percentage bonuses</legend><div data-award-bonuses></div><button type="button" data-add-award-bonus>Add bonus</button></fieldset><h4>Published awards</h4><p>${published.map(row=>esc(row.join(' '))).join(' · ')||'None'}</p><p data-award-error aria-live="polite"></p>`;
    const area=section.querySelector('[data-award-bonuses]');
    if(linked)section.querySelector('p').textContent='Distribution draft: '+this.roundDraft.name+'. Save awards to attach them without publishing.';
    const items=snapshot.rows.filter(row=>!row.combatStyle?.issues.length&&!row.memberOfStyles?.length);
    const read=()=>{
      const ticks=Object.fromEntries([...section.querySelectorAll('[data-award-stat]')].filter(input=>input.value!=='').map(input=>[input.dataset.awardStat,Number(input.value)]));
      const bonuses=[...area.children].map(row=>({id:row.querySelector('select').value,count:Number(row.querySelector('input').value)}));
      return {ticks,bonuses,reputation:Number(section.querySelector('[data-award-reputation]').value)};
    };
    const saveDraft=()=>{
      const awards=read();
      for(const input of section.querySelectorAll('input'))if(input.validity.badInput){awards.reputation=NaN;break;}
      this.awardDrafts.set(actor.uuid,awards);
      const error=section.querySelector('[data-award-error]');
      try{
        if([...section.querySelectorAll('input')].some(input=>!input.validity.valid))throw new Error('Enter whole numbers in the permitted range.');
        planAwards(actor,snapshot,awards);error.textContent='';return awards;
      }catch(reason){error.textContent=reason.message;return null;}
    };
    if(linked){
      const save=document.createElement('button');save.type='button';save.dataset.saveAwardsToDraft='';save.textContent='Save awards to draft';section.append(save);
      save.onclick=async()=>{
        const awards=saveDraft();
        if(!awards)return;
        save.disabled=true;
        try {
          const current=this.roundDraft;
          this.roundDraft=await saveRoundDraft({...current,awards:{...current.awards,[actor.uuid]:awards}});
          ui.notifications.info('Awards saved to the distribution draft.');
        }catch(error){ui.notifications.error(error.message);}
        finally{save.disabled=false;}
      };
    }
    const addBonus=({id='',count=''}={})=>{
      const row=document.createElement('div');row.className='kp-actions';
      row.innerHTML=`<label>Skill, passion or rune<select><option value="">Choose an entry</option>${items.map(item=>`<option value="${esc(item.id)}">${esc(item.name)} (${esc(item.type)}, ${esc(item.effective??item.raw)}%)</option>`).join('')}</select></label><label>Bonus (%)<input type="number" min="1" step="1" value="${esc(count||'')}"></label><button type="button">Remove</button>`;
      row.querySelector('select').value=id;
      row.querySelector('button').onclick=()=>{row.remove();saveDraft();};
      area.append(row);
    };
    for(const bonus of draft?.bonuses??[])addBonus(bonus);
    section.addEventListener('input',saveDraft);
    section.querySelector('[data-add-award-bonus]').onclick=()=>{addBonus();saveDraft();};
    const show=()=>{section.hidden=this.screen!=='awards';tab.setAttribute('aria-pressed',String(!section.hidden));};
    for(const other of nav.children)other.addEventListener('click',show);
    tab.addEventListener('click',()=>{
      this.screen='awards';
      for(const screen of panel.querySelectorAll('[data-screen]'))screen.hidden=screen!==section;
      for(const button of nav.children)button.setAttribute('aria-pressed',String(button===tab));
      root.querySelector('[data-save-actions]').hidden=Boolean(linked);
    });
    show();
  }
  editTrainingConversion(container,actor,id,state) {
    try {
      requireGM();
      if(!this.dossierReady)throw new Error('Initialize the dossier in Maintenance first.');
      if(this.downtimeEditor?.dirty)throw new Error('Save private downtime details first.');
      if(state.dirty)throw new Error('Save or reload the distribution before converting Training.');
      const activity=privateDowntime(actor).activities.find(item=>item.id===id),remaining=activity.invested-convertedTrainingDP(activity);
      trainingConversionPlan(actor,id,remaining);
      container.innerHTML=`<form data-training-conversion-form><p>1 invested DP = 1 TP. Converted DP remain recorded as invested progress and cannot be converted again.</p><label>DP to convert<input name="dp" type="number" min="1" max="${remaining}" step="1" value="${remaining}" required></label><button type="submit">Review conversion</button><button type="button" data-cancel-conversion>Cancel</button><p data-conversion-error></p></form>`;
      const form=container.querySelector('form');form.querySelector('[data-cancel-conversion]').onclick=()=>container.replaceChildren();
      form.onsubmit=async event=>{
        event.preventDefault();const controls=[...this.element.querySelectorAll('input,select,button')],disabled=controls.map(control=>control.disabled);
        try {
          requireGM();if(state.dirty||this.downtimeEditor?.dirty)throw new Error('Save or reload pending edits before conversion.');
          const dp=Number(form.elements.dp.value),plan=trainingConversionPlan(actor,id,dp);controls.forEach(control=>control.disabled=true);
          const confirmed=await foundry.applications.api.DialogV2.confirm({window:{title:'Convert Training DP to TP'},content:`<p><strong>${escapeHTML(plan.title)}</strong>: convert ${dp} invested DP into ${dp} TP?</p><p>Base TP assigned: ${plan.beforeTP} → ${plan.afterTP}. Seasonal TP bonuses are kept. ${plan.available-dp} invested DP remain unconverted.</p><p>DP invested are kept in the activity history. No skill or characteristic value changes. The player must reload notes to use the newly assigned TP.</p>`,yes:{label:'Convert / publish TP'},no:{label:'Cancel',default:true}});
          if(confirmed!==true)return;
          await convertTrainingDP(actor,id,dp,plan);
          this.loadState(readPlayerActor(actor,game.user,'gm'));await this.refresh();
          ui.notifications.info(`${dp} DP converted to ${dp} TP. Reload PC notes before allocating them.`);
        }catch(error){form.querySelector('[data-conversion-error]').textContent=error.message;ui.notifications.error(error.message);if(dmDossiers.get(actor.uuid)?.data.downtimePending||actor.flags?.world?.companionManager?.active){this.managerMode='maintenance';await this.refresh();}}
        finally{controls.forEach((control,index)=>control.disabled=disabled[index]);}
      };
    }catch(error){ui.notifications.error(error.message);}
  }
  editDowntimeDetails(container,actor,id,state) {
    try {
      requireGM();
      if(!this.dossierReady)throw new Error('Initialize the dossier in Maintenance first.');
      if(this.downtimeEditor?.dirty)throw new Error('Save private downtime details first.');
          if(state.dirty)throw new Error('Save the request before editing private activity details.');
      const activity=privateDowntime(actor).activities.find(a=>a.id===id),wish=state.draft.downtime?.requests.find(a=>a.id===id),base=activity??wish;
      if(!base)throw new Error('Reload the saved activity first.');
      container.innerHTML=`<form data-dm-activity-form><label>DP required (blank = not set)<input name="required" type="number" min="${activity?.invested??0}" max="1000000" step="1" value="${activity?.required??''}"></label><label><input name="showRequired" type="checkbox" ${activity?.showRequired?'checked':''}> Show required DP to player</label><label>Published DM response<textarea name="response" rows="4" maxlength="10000">${escapeHTML(activity?.response??'')}</textarea></label><label>Secret DM notes<textarea name="secret" rows="4" maxlength="10000">${escapeHTML(activity?.secret??'')}</textarea></label><label>Status<select name="status">${Object.entries(downtimeStatuses).map(([key,label])=>`<option value="${key}" ${(activity?.status??'open')===key?'selected':''}>${escapeHTML(key==='complete'&&wish?'Completed (after applying pending request)':label)}</option>`).join('')}</select></label><label><input name="completeOnApply" type="checkbox" ${activity?.completeOnApply?'checked':''}> Complete when progression is applied</label><p class="kp-help">With a pending request, Completed schedules closure after applying its DP and Training. Without a pending request, Completed closes the activity immediately. The checkbox can schedule closure on the next request for this activity.</p><button type="submit">Save details / publish response</button><button type="button" data-close-dm-editor>Close</button><p data-dm-activity-error></p></form>`;
      const form=container.querySelector('form');
      const completionChoice=()=>{
        const status=form.elements.status.value,checkbox=form.elements.completeOnApply;
        checkbox.disabled=status!=='open';
        if(status==='complete'&&wish)checkbox.checked=true;
        else if(status!=='open')checkbox.checked=false;
      };completionChoice();form.elements.status.addEventListener('change',completionChoice);
      const appControls=[...this.element.querySelectorAll('button,input,select')],previousDisabled=appControls.map(c=>c.disabled);
      this.downtimeEditor={actorId:actor.id,dirty:false};
      form.oninput=()=>{this.downtimeEditor.dirty=true;for(const control of appControls)if(!form.contains(control))control.disabled=true;};
      form.querySelector('[data-close-dm-editor]').onclick=async()=>{if(this.downtimeEditor.dirty&&await foundry.applications.api.DialogV2.confirm({window:{title:'Discard private activity edits'},content:'<p>Discard the unsaved private details in this editor?</p>',yes:{label:'Discard'},no:{label:'Keep editing',default:true}})!==true)return;appControls.forEach((c,i)=>c.disabled=previousDisabled[i]);this.downtimeEditor=null;container.replaceChildren();};
      form.onsubmit=async event=>{
        event.preventDefault();const buttons=[...form.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
        try {
          if(state.dirty)throw new Error('Save or reload the distribution before publishing.');
          await publishDowntimeActivity(actor,id,{required:form.elements.required.value===''?null:Number(form.elements.required.value),showRequired:form.elements.showRequired.checked,response:form.elements.response.value.trim(),secret:form.elements.secret.value.trim(),status:form.elements.status.value,completeOnApply:form.elements.completeOnApply.checked},state.fingerprint);
          const scheduled=privateDowntime(actor).activities.find(activity=>activity.id===id)?.completeOnApply;
          this.downtimeEditor=null;this.loadState(readPlayerActor(actor,game.user,'gm'));await this.refresh();ui.notifications.info(scheduled?'Details saved. Activity will complete when its next request is applied.':'Activity details saved. Public response published; secret notes remain in the DM dossier.');
        }catch(error){form.querySelector('[data-dm-activity-error]').textContent=error.message;ui.notifications.error(error.message);buttons.forEach(b=>b.disabled=false);}
      };
    }catch(error){ui.notifications.error(error.message);}
  }
  attachManagerMaintenance(root,actor) {
    const panel=root.querySelector('.kp-player-panel'),nav=panel.querySelector('.kp-screen-nav');
    let summary=panel.querySelector('[data-screen=summary]');
    if(!summary){
      summary=document.createElement('section');summary.dataset.screen='summary';summary.className='kp-screen';
      summary.textContent='The saved request needs attention. Open Maintenance to repair it.';
      panel.append(summary);
    }
    const maintenance=document.createElement('section');maintenance.dataset.screen='maintenance';maintenance.className='kp-screen';root.insertBefore(maintenance,root.querySelector('footer'));
    const show=()=>{
      for(const section of panel.querySelectorAll('[data-screen]'))section.hidden=section.dataset.screen!==this.screen;
      for(const button of nav.children)button.setAttribute('aria-pressed',String(button.dataset.screenTab===this.screen));
    };
    for(const button of nav.children)button.addEventListener('click',()=>{this.screen=button.dataset.screenTab;show();});
    show();
    const cached=dmDossiers.get(actor.uuid),linked=actor.flags?.world?.companionManager?.schema===2,ready=linked&&cached&&!this.dossierError&&Object.keys(actor.flags.world.companionManager).every(key=>['schema','dossier','active'].includes(key));
    const management=document.createElement('div');management.className='kp-manager-admin';
    management.innerHTML=`<h3>Manager administration</h3><p>${this.dossierError?escapeHTML(this.dossierError):ready?`Private dossier ready for ${escapeHTML(actor.name)}.`:'Initialize the DM compendium and migrate this character before using the manager.'}</p><div class="kp-actions"><button type="button" data-initialize-dossier>Initialize / migrate character</button><button type="button" data-repair-pack>Repair permissions / unlock</button><button type="button" data-open-pack>Open DM compendium</button><button type="button" data-open-dossier ${ready?'':'disabled'}>Open character dossier</button><button type="button" data-reload-dossier ${linked?'':'disabled'}>Reload dossier</button>${cached?.data.synchronizationPending?'<button type="button" data-resume-sync>Recover DM synchronization</button>':''}${cached&&(cached.data.downtimePending||(actor.flags?.world?.companionManager?.active&&!cached.data.progression.active&&!cached.data.characteristicPending&&!cached.data.synchronizationPending&&!cached.data.resynchronizationPending))?'<button type="button" data-resume-downtime>Recover publication / release lock</button>':''}${cached?.data.characteristicPending?'<button type="button" data-resume-characteristics>Recover characteristic update</button>':''}</div><p class="kp-help">One journal per character. Private pages: Identity, Characteristic ticks, Progression history, Export history, Downtime — Active / Completed / Failed, Downtime — DM, Private notes, Migration archive. Generated tracking pages are maintained by the manager; edit private downtime and notes in the dossier.</p>`;
    maintenance.prepend(management);
    if(linked) {
      const tools=document.createElement('details');
      tools.innerHTML='<summary>Dossier recovery</summary><p class="kp-help">Repair missing journal pages, or rebuild a missing or damaged dossier. A full DM JSON backup can restore private history. The current character sheet is kept.</p><div class="kp-actions"><button type="button" data-repair-dossier>Repair / rebuild from sheet</button><label>Full DM backup (JSON)<input type="file" accept=".json,application/json" data-recovery-file></label><button type="button" data-rebuild-backup>Rebuild from backup</button></div>';
      management.append(tools);
      if(!this.states.get(actor.id)?.error){
        const cancel=document.createElement('button');cancel.type='button';cancel.dataset.cancelCharacterRound='';cancel.textContent='Cancel open distribution';summary.append(cancel);
      }
    }
    const downtime=panel.querySelector('[data-screen=downtime]'),state=this.states.get(actor.id);
    if(ready&&downtime&&!state?.error){
      const rows=(state.draft.downtime?.activities??[]).filter(activity=>activity.status!=='open');
      const store=cached.data.downtime;
      const archived=(store?.activities??[]).filter(activity=>activity.status!=='open'&&store.archivedIds?.includes(activity.id));
      const archive=document.createElement('details');
      archive.innerHTML=`<summary>Archive closed activities from player view</summary><p>The private dossier retains the full activity and history. Archive once its result has been shared with the player.</p>${rows.map(activity=>`<label><input type="checkbox" value="${escapeHTML(activity.id)}"> ${escapeHTML(activity.title)} · ${escapeHTML(downtimeStatuses[activity.status])}</label>`).join('<br>')||'<p>No published closed activities.</p>'}<button type="button" data-archive-closed ${rows.length?'':'disabled'}>Archive selected</button>`;
      downtime.append(archive);
      if(archived.length){
        const history=document.createElement('details');
        history.innerHTML=`<summary>Private archive (${archived.length})</summary>${archived.map((activity,index)=>`<p>${escapeHTML(activity.title)} · ${escapeHTML(downtimeStatuses[activity.status])} <button type="button" data-edit-archived="${index}">Review / reopen</button></p>`).join('')}<div data-archive-editor></div>`;
        downtime.append(history);
        for(const button of history.querySelectorAll('[data-edit-archived]'))button.onclick=()=>this.editDowntimeDetails(history.querySelector('[data-archive-editor]'),actor,archived[Number(button.dataset.editArchived)].id,state);
      }
      archive.querySelector('button').onclick=()=>execute(async()=>{
        const ids=Array.from(archive.querySelectorAll('input:checked'),input=>input.value);
        if(!ids.length)throw new Error('Select at least one closed activity.');
        if(await foundry.applications.api.DialogV2.confirm({window:{title:'Archive closed activities'},content:`<p>Remove ${ids.length} closed activity result(s) from the player view? All details remain in the private dossier.</p>`,yes:{label:'Archive'},no:{label:'Keep visible',default:true}})!==true)return;
        const count=await archiveClosedDowntime(actor,ids,state.fingerprint);
        this.loadState(readPlayerActor(actor,game.user,'gm'));ui.notifications.info(`${count} closed activity result(s) archived in the private dossier.`);
      });
    }
    const execute=async operation=>{
      const buttons=[...root.querySelectorAll('button')],disabled=buttons.map(button=>button.disabled);buttons.forEach(button=>{button.disabled=true;});
      try{requireGM();if(this.states.get(actor.id)?.dirty||this.downtimeEditor?.dirty)throw new Error('Save or reload unsaved changes before continuing.');await operation();await this.refresh();}
      catch(error){ui.notifications.error(error.message);management.querySelector('p').textContent=error.message;}
      finally{buttons.forEach((button,index)=>{button.disabled=disabled[index];});}
    };
    management.querySelector('[data-initialize-dossier]').addEventListener('click',()=>execute(async()=>{await initializeDMPack();await migrateDMDossier(actor);this.loadState(readPlayerActor(actor,game.user,'gm'));ui.notifications.info('Private dossier verified; shared character cleaned.');}));
    management.querySelector('[data-repair-pack]').addEventListener('click',()=>execute(initializeDMPack));
    management.querySelector('[data-open-pack]').addEventListener('click',()=>execute(async()=>checkDMPack(game.packs?.get(dmPackId)).render(true)));
    management.querySelector('[data-open-dossier]').addEventListener('click',()=>execute(async()=>{const document=await loadDMDossier(actor);await document.sheet.render({force:true});}));
    management.querySelector('[data-reload-dossier]').addEventListener('click',()=>execute(async()=>{await loadDMDossier(actor);this.loadState(readPlayerActor(actor,game.user,'gm'));}));
    management.querySelector('[data-resume-sync]')?.addEventListener('click',()=>execute(async()=>{await resumeDMExchange(actor);this.loadState(readPlayerActor(actor,game.user,'gm'));}));
    management.querySelector('[data-resume-downtime]')?.addEventListener('click',()=>execute(async()=>{await resumeDowntimePublication(actor);this.loadState(readPlayerActor(actor,game.user,'gm'));}));
    management.querySelector('[data-resume-characteristics]')?.addEventListener('click',()=>execute(async()=>{await resumeCharacteristics(actor);this.loadState(readPlayerActor(actor,game.user,'gm'));}));
    const recoveryConfirm=async backup=>foundry.applications.api.DialogV2.confirm({window:{title:'Recover private character dossier'},content:backup?'<p>Rebuild the missing or damaged private dossier from the selected Manager DM backup? Current character values and notes will be kept.</p>':'<p>Repair generated pages if the private data are readable. If the dossier is missing or damaged, rebuild from the public notes only: private history, secrets and ticks cannot be recovered from the sheet.</p>',yes:{label:'Recover dossier'},no:{label:'Cancel',default:true}});
    const recover=async backup=>{
      if(await recoveryConfirm(backup)!==true)return;
      const {mode}=await recoverDMDossier(actor,{backup});
      this.loadState(readPlayerActor(actor,game.user,'gm'));
      ui.notifications.info(mode==='pages'?'Private dossier pages repaired.':'Private dossier rebuilt. Character values and notes were kept.');
    };
    management.querySelector('[data-repair-dossier]')?.addEventListener('click',()=>execute(()=>recover(null)));
    management.querySelector('[data-rebuild-backup]')?.addEventListener('click',()=>execute(async()=>{
      const file=management.querySelector('[data-recovery-file]').files[0];
      if(!file)throw new Error('Select a full Manager DM JSON backup first.');
      await recover(await file.text());
    }));
    const cancelButton=summary.querySelector('[data-cancel-character-round]');
    if(cancelButton){
      cancelButton.disabled=!ready||Boolean(actor.flags.world.companionManager.active)||Boolean(this.states.get(actor.id)?.error);
      cancelButton.onclick=()=>execute(async()=>{
        const state=this.states.get(actor.id);
        if(await foundry.applications.api.DialogV2.confirm({window:{title:'Cancel open distribution'},content:'<p>Remove unspent XP, TP and DP, seasonal rewards, and unprocessed requests for this character? Applied progression, completed activities and private history are kept.</p>',yes:{label:'Cancel distribution'},no:{label:'Keep distribution',default:true}})!==true)return;
        await cancelUnappliedDistribution(actor,state.fingerprint);
        this.loadState(readPlayerActor(actor,game.user,'gm'));
        ui.notifications.info('Open distribution cancelled. Applied progression was kept.');
      });
    }
    // Compendium storage is mandatory for native operations in the current UI.
    if(!ready)for(const control of root.querySelectorAll('[data-save],[data-export],[data-save-training-settings],[data-initial-dex],[data-species-maximum],[data-save-characteristic-ticks],[data-collect-characteristic-ticks],[data-apply-characteristics]'))control.disabled=true;
    this.dossierReady=Boolean(ready);attachReferenceManager(this,maintenance,actor,Boolean(ready));
    const fold=(label,key,...nodes)=>{
      const details=document.createElement('details');details.dataset.maintenanceGroup=key;
      const heading=document.createElement('summary');heading.textContent=label;details.append(heading,...nodes.filter(Boolean));
      details.open=this.maintenanceGroups?.has(key)??false;
      details.ontoggle=()=>{this.maintenanceGroups??=new Set();if(details.open)this.maintenanceGroups.add(key);else this.maintenanceGroups.delete(key);};
      maintenance.append(details);
      return details;
    };
    const buttons=management.querySelector('.kp-actions');
    const pending=buttons.querySelector('[data-resume-sync],[data-resume-downtime],[data-resume-characteristics]')||maintenance.querySelector('[data-resume-reference]');
    const primary=pending?(buttons.contains(pending)?pending:null):ready?buttons.querySelector('[data-open-dossier]'):linked?null:buttons.querySelector('[data-initialize-dossier]');
    const compendium=fold('Compendium','compendium',...Array.from(buttons.children).filter(control=>control!==primary&&control!==pending));
    const recovery=management.querySelector('details');
    const backups=fold('Backups & restore','backups',maintenance.querySelector('.kp-reference-manager'),recovery);
    if((!ready&&linked)||pending?.dataset.resumeReference!==undefined)backups.open=true;
    if(!ready&&linked&&recovery)recovery.open=true;
    if(!ready&&linked&&this.dossierError?.includes('permissions'))compendium.open=true;
    if(ready){
      const log=document.createElement('section'),existing=playerLogDocuments(actor)[0];
      log.innerHTML=`<h3>Player logbook access</h3><p>Choose who may read this character’s tick balances and published downtime results. Only explicit character Owners are eligible. The logbook does not include private notes or the private dossier.</p><fieldset><legend>Readers (read only)</legend>${eligiblePlayerLogUsers(actor).map(user=>`<label><input type="checkbox" value="${escapeHTML(user.id)}" ${existing?.ownership?.[user.id]===2?'checked':''}> ${escapeHTML(user.name??user.id)}</label><br>`).join('')||'<p>No explicit player Owners. Assign character ownership first.</p>'}</fieldset><button type="button" data-publish-player-log>Save access / publish logbook</button>`;
      fold('Player access','player-access',log);
      log.querySelector('button').onclick=()=>execute(async()=>{
        const recipients=Array.from(log.querySelectorAll('input:checked'),input=>input.value);
        await publishPlayerLog(actor,{recipients});
        ui.notifications.info('Player logbook published with the selected read-only access.');
      });
    }
    for(const id of ['summary','characteristics','progression','training','downtime']){const ordered=nav.querySelector(`[data-screen-tab="${id}"]`);if(ordered)nav.append(ordered);}
  }
  attachCharacteristics(root,actor,snapshot) {
    const state=this.states.get(actor.id);
    if(state.error)return;
    const panel=root.querySelector('.kp-player-panel'),nav=panel.querySelector('.kp-screen-nav');
    const screen=document.createElement('section');screen.className='kp-screen';screen.dataset.screen='characteristics';
    screen.innerHTML=`<div class="kp-training-settings"><label>Initial DEX<input data-initial-dex type="number" min="1" max="1000" step="1" value="${state.draft.training.initialDex??''}"></label><label>Species maximum<input data-species-maximum type="number" min="1" max="1000" step="1" value="${state.draft.training.speciesMaximum??''}"></label><button type="button" data-save-training-settings>Save settings / DM publication</button></div><div data-characteristic-body></div>`;
    panel.insertBefore(screen,panel.querySelector('[data-state]'));
    for(const button of nav.children)button.addEventListener('click',()=>{screen.hidden=true;});
    const tab=document.createElement('button');tab.type='button';tab.dataset.screenTab='characteristics';tab.textContent='Characteristics';nav.append(tab);
    const display=()=>{for(const section of panel.querySelectorAll('[data-screen]'))section.hidden=section.dataset.screen!==(this.screen??'progression');for(const button of nav.children)button.setAttribute('aria-pressed',String(button.dataset.screenTab===(this.screen??'progression')));};
    tab.addEventListener('click',()=>{this.screen='characteristics';render();display();});
    const rule='table21';
    const render=()=>{
      const entered=new Map([...screen.querySelectorAll('[data-force-ticks]')].map(input=>[input.dataset.forceTicks,input.value]));
      const fresh=readPlayerActor(actor,game.user,'gm'),rows=characteristicRows(fresh,state.draft.training,rule);
      const dossier=dmDossiers.get(actor.uuid)?.data;
      const pendingTicks=new Map();
      let review=null,seasonalRequests=false;
      if(dossier&&!dossier.progression.active){
        try {
          const saved=readReadableDistribution(actor.system.background.biography,fresh);
          const seasonal=saved.draft.seasons?.filter(reward=>reward.choice==='stat')??[];
          seasonalRequests=seasonal.length>0;
          if(saved.origin==='GM declaration'){
            for(const row of rows){
              const awards=dossier.synchronization?.awards?.ticks?.[row.key]??0;
              const seasons=seasonal.filter(reward=>reward.stat===row.key).length;
              if(awards||seasons)pendingTicks.set(row.key,{awards,seasons});
            }
            if(pendingTicks.size&&!state.dirty&&!this.downtimeEditor?.dirty)review=progressionPlan(actor);
          }
        }catch{/* Summary shows the validation error for this distribution. */}
      }
      const pendingCell=row=>{
        const pending=pendingTicks.get(row.key);
        if(!pending)return '—';
        const sources=[pending.awards?`+${escapeHTML(pending.awards)} Awards`:'',pending.seasons?`+${pending.seasons} Season training`:''].filter(Boolean).join(' · ');
        const change=review?.statChanges.find(change=>change.key===row.key);
        const eligible=review?.statOptions.find(option=>option.key===row.key);
        return sources+(change?`<br>${change.after.ticks} ticks at validation${eligible?' · +1 available':''}`:'');
      };
      screen.querySelector('[data-characteristic-body]').innerHTML=`<h3>Characteristics</h3><div class="kp-actions"><button type="button" data-collect-characteristic-ticks ${rows.some(row=>row.checked)?'':'disabled'}>Collect Experience ticks</button></div><p>DM only. Each application increases eligible characteristics by one point and spends the displayed ticks. Repeat after reviewing the new costs to increase them again.</p>
        <p>Collect Experience ticks adds one tick per checked Foundry toggle. Awards and seasonal stat ticks are credited when you apply the distribution in Summary. You can spend them there during the same validation.</p>
        ${pendingTicks.size?'<button type="button" data-review-characteristic-ticks>Review distribution in Summary</button>':''}
        <p>Tick cost (+1): current value ≤9: 1 · 10–15: 2 · 16–17: 3 · 18–19: 4 · 20: 5.</p>
        <p class="kp-help">This table applies to a species maximum of 21. Save the settings above before updating characteristics. INT and SIZ are displayed for reference and cannot be increased by training.</p>
        <div class="kp-characteristics-table"><table><thead><tr><th>Characteristic</th><th>Current</th><th>Maximum</th><th>Saved ticks</th><th>Foundry Experience</th><th>Pending reward ticks</th><th>Force ticks</th><th>Cost +1</th><th>With saved ticks</th></tr></thead><tbody>${rows.map(row=>`<tr data-characteristic="${row.key}"><td>${row.label}</td><td>${row.value??'—'}</td><td>${row.maximum??'—'}${['intelligence','size'].includes(row.key)?' (no training)':''}</td><td data-characteristic-ticks>${row.ticks}</td><td data-characteristic-experience>${row.checked?'✓':'—'}</td><td data-characteristic-pending>${pendingCell(row)}</td><td><input type="number" min="0" max="1000000" step="1" data-force-ticks="${row.key}" placeholder="Unchanged" aria-label="Force ${row.label} ticks"></td><td>${row.cost??'—'}</td><td>${row.eligible?`${row.value+1} · ${row.ticks-row.cost} ticks left`:escapeHTML(row.reason||'Not enough ticks')}</td></tr>`).join('')}</tbody></table></div>
        <div class="kp-actions"><button type="button" data-save-characteristic-ticks>Save forced ticks</button><button type="button" data-apply-characteristics ${!seasonalRequests&&rows.some(row=>row.eligible)?'':'disabled'}>Apply characteristic increases</button></div>
        <p data-characteristic-status></p>`;
      for(const input of screen.querySelectorAll('[data-force-ticks]'))input.value=entered.get(input.dataset.forceTicks)??'';
      const run=async mode=>{
        const controls=[...root.querySelectorAll('input,select,button')],disabled=controls.map(control=>control.disabled);
        try {
          requireGM();
          if(!this.dossierReady||actor.flags?.world?.companionManager?.schema!==2)throw new Error('Initialize / migrate the character dossier in Maintenance first.');
          if(this.downtimeEditor?.dirty)throw new Error('Save private downtime details first.');
          if(state.dirty)throw new Error('Save the distribution or reload the notes before changing characteristics.');
          const inputs=[...screen.querySelectorAll('[data-force-ticks]')],forced={};
          if(mode!=='force'&&inputs.some(input=>input.value!==''||input.validity.badInput))throw new Error('Save or clear the forced tick fields first.');
          if(mode==='force')for(const input of inputs)if(input.value!=='')forced[input.dataset.forceTicks]=Number(input.value);
          const options={mode,forced,rule},plan=characteristicPlan(actor,options);
          controls.forEach(control=>{control.disabled=true;});
          const confirmed=await foundry.applications.api.DialogV2.confirm({window:{title:mode==='collect'?'Collect characteristic Experience ticks':mode==='increase'?'Apply characteristic increases':'Set characteristic tick counters'},content:`<p><strong>Have you exported a backup of ${escapeHTML(actor.name)}?</strong></p><ul>${plan.changes.map(change=>`<li>${change.label}: ${change.before.value} → ${change.after.value}; ticks ${change.before.ticks} → ${change.after.ticks}${change.spent?` (${change.spent} spent)`:''}${mode==='collect'?'; Experience toggle cleared':''}</li>`).join('')}</ul><p>${mode==='collect'?'One new tick per checked Experience toggle; those toggles will be cleared.':mode==='increase'?'One point per eligible characteristic.':'Entered counts replace existing counts; blank fields stay unchanged.'} ${this.exportAfter?'Export after update is enabled.':''}</p>`,yes:{label:'Apply',icon:'fas fa-check'},no:{label:'Cancel',default:true}});
          if(confirmed!==true)return;
          await applyCharacteristics(actor,options,game.user,plan);
          this.loadState(readPlayerActor(actor,game.user,'gm'));
          if(this.exportAfter)try {const filename=await exportGMCharacter(actor,game.user,'After application');this.lastExports.set(actor.uuid,{filename,at:new Date().toISOString()});}catch(error){ui.notifications.error(`Characteristics saved; export failed: ${error.message}`);}
          ui.notifications.info(mode==='collect'?'Experience ticks collected and toggles cleared.':mode==='increase'?'Characteristics increased and ticks spent.':'Characteristic tick counters saved.');
          await this.refresh();
        } catch(error){ui.notifications.error(error.message);screen.querySelector('[data-characteristic-status]').textContent=error.message;}
        finally {controls.forEach((control,index)=>{control.disabled=disabled[index];});}
      };
      screen.querySelector('[data-save-characteristic-ticks]').addEventListener('click',()=>run('force'));
      screen.querySelector('[data-collect-characteristic-ticks]').addEventListener('click',()=>run('collect'));
      screen.querySelector('[data-apply-characteristics]').addEventListener('click',()=>run('increase'));
      screen.querySelector('[data-review-characteristic-ticks]')?.addEventListener('click',()=>nav.querySelector('[data-screen-tab=summary]').click());
    };
    for(const [selector,key]of [['[data-initial-dex]','initialDex'],['[data-species-maximum]','speciesMaximum']])screen.querySelector(selector).addEventListener('input',event=>{
      state.draft.training[key]=event.target.value===''?null:Number(event.target.value);state.dirty=true;
      render();this.renderSeasonTraining?.();this.updateDistributionSummary?.();
    });
    screen.querySelector('[data-save-training-settings]').addEventListener('click',()=>root.querySelector('[data-save]').click());
    render();display();
  }
}
import { eligiblePlayerLogUsers, publishPlayerLog } from './dm-player-log.mjs';
import { playerLogDocuments } from './player-log.mjs';
