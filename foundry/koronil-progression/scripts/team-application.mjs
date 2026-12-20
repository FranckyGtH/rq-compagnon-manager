import { escapeHTML } from './core.mjs';
import { awardText } from './awards.mjs';
import { initializeDMPack } from './dm-compendium.mjs';
import { seasons } from './season-training.mjs';
import { groupActors, listManagerGroups, saveManagerTeam, previewManagerRound, createManagerRound, resumeManagerRound, trackManagerRound, cancelManagerRound, exportRoundBackup, roundRestorePlan, restoreRoundCharacter } from './team-rounds.mjs';
import { saveRoundDraft, markRoundDraftPublished } from './team-rounds.mjs';

export async function attachTeamManager(app,root) {
  const esc=escapeHTML,footer=root.querySelector('footer');
  const individual=document.createElement('div');individual.className='kp-character-mode';
  for(const node of [...root.children].slice(1))if(node!==footer)individual.append(node);
  const nav=document.createElement('div');nav.className='kp-screen-nav';
  nav.innerHTML='<button type="button" data-manager-mode="rounds">Distribution Rounds</button><button type="button" data-manager-mode="teams">Teams</button><button type="button" data-manager-mode="character">Character</button><button type="button" data-manager-mode="maintenance">Maintenance</button>';
  const panel=document.createElement('section');panel.className='kp-group-panel';
  root.insertBefore(nav,footer);root.insertBefore(panel,footer);root.insertBefore(individual,footer);
  if(!app.managerMode)app.managerMode=app.screen==='summary'?'rounds':'character';
  const isDirty=uuid=>{const actor=groupActors().find(a=>a.uuid===uuid);return Boolean(actor&&app.states.get(actor.id)?.dirty)||Boolean(app.downtimeEditor?.dirty);};
  async function renderGroups() {
    let groups;
    try {groups=await listManagerGroups();}
    catch(error) {
      panel.innerHTML='<p role="status">'+esc(error.message)+'</p><button type="button" data-group-init>Initialize / repair DM compendium</button>';
      panel.querySelector('[data-group-init]').onclick=()=>run(async()=>{
        const yes=await foundry.applications.api.DialogV2.confirm({window:{title:'Prepare private DM compendium'},content:'<p>Initialize or repair permissions and unlock the existing private Manager compendium?</p>',yes:{label:'Prepare compendium'},no:{label:'Cancel',default:true}});
        if(yes===true){await initializeDMPack();await renderGroups();}
      });
      return;
    }
    const teams=groups.filter(g=>g.kind==='team').sort((a,b)=>a.name.localeCompare(b.name));
    if(app.managerMode==='teams') {
      const selected=teams.find(t=>t.id===app.teamEditId);
      panel.innerHTML=`<h3>Teams</h3><div class="kp-group-line"><label>Saved team<select data-team-edit><option value="">New team</option>${teams.map(t=>`<option value="${esc(t.id)}" ${t===selected?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label></div>
        <form data-team-form><label>Team name<input name="teamName" maxlength="100" required value="${esc(selected?.name??'')}"></label><fieldset><legend>World characters</legend><div class="kp-team-members">${groupActors().map(a=>`<label><input type="checkbox" name="member" value="${esc(a.uuid)}" ${selected?.members.some(m=>m.uuid===a.uuid)?'checked':''}> ${esc(a.name)}</label>`).join('')||'<p>No world characters found.</p>'}</div></fieldset><button type="submit">Save team</button></form>`;
      panel.querySelector('[data-team-edit]').onchange=event=>{app.teamEditId=event.target.value;void run(renderGroups);};
      panel.querySelector('form').onsubmit=event=>{
        event.preventDefault();
        const form=new FormData(event.currentTarget);
        void run(async()=>{
          const team=await saveManagerTeam({id:selected?.id,revision:selected?.revision,name:form.get('teamName'),actorUuids:form.getAll('member')});
          app.teamEditId=team.id;app.roundTeamId=team.id;await renderGroups();ui.notifications.info('Team saved in the private DM compendium.');
        });
      };
      return;
    }
    const rounds=groups.filter(g=>g.kind==='round').sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
    const drafts=groups.filter(g=>g.kind==='draft'&&!g.publishedAs&&!rounds.some(round=>round.sourceDraft===g.id)).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
    if(app.roundDraft===undefined&&drafts.length===1&&!app.roundName)app.loadRoundDraft(drafts[0]);
    const activeRound=rounds.find(r=>r.id===app.managerRoundId)??rounds[0];
    const team=teams.find(t=>t.id===app.roundTeamId)??teams[0];
    panel.innerHTML=`<h3>Distribution Rounds</h3><p>Send the same base rewards to a team, then review and apply each character separately.</p>
      <details data-round-create ${app.roundCreateOpen||!activeRound?'open':''}><summary>Prepare a new distribution</summary>
      ${team?`<form data-round-form><div class="kp-group-line"><label>Team<select name="team">${teams.map(t=>`<option value="${esc(t.id)}" ${t===team?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label><label>Distribution name<input name="roundName" required maxlength="100" value="${esc(app.roundName??'')}"></label>
      ${['xp','tp','dp'].map(k=>`<label>${k.toUpperCase()} per character<input name="${k}" type="number" min="0" max="1000000" step="1" required value="${esc(app.roundAmounts?.[k]??0)}"></label>`).join('')}</div>
      <div class="kp-group-line"><label>Seasonal reward<select data-round-season>${seasons.map(season=>`<option>${esc(season)}</option>`).join('')}</select></label><button type="button" data-round-season-add>Add reward</button><span data-round-seasons></span></div>
      <p class="kp-help">Leave an override blank to use the team amount. Uncheck Include for absent characters.</p>
      <div class="kp-group-table"><table><thead><tr><th>Include</th><th>Character</th><th>XP override</th><th>TP override</th><th>DP override</th><th>Season rewards</th></tr></thead><tbody>${team.members.map(m=>`<tr data-round-member="${esc(m.uuid)}"><td><input type="checkbox" data-include checked aria-label="Include ${esc(m.name)}"></td><td>${esc(m.name)}</td>${['xp','tp','dp'].map(k=>`<td><input data-override="${k}" aria-label="${k.toUpperCase()} for ${esc(m.name)}" type="number" min="0" max="1000000" step="1" placeholder="Team"></td>`).join('')}<td><label><input type="checkbox" data-skip-seasons> Skip</label></td></tr>`).join('')}</tbody></table></div>
      <button type="button" data-save-round-draft>Save draft</button><button type="submit">Preview distribution</button></form><div data-round-preview></div>`:'<p>Create a team in Teams first.</p>'}</details>
      <h3>Follow-up</h3><div data-round-drafts>${drafts.map(draft=>`<p><button type="button" data-open-round-draft="${esc(draft.id)}">${esc(draft.name)} · ${esc(draft.teamName)} · Draft</button></p>`).join('')}</div>${activeRound?`<div class="kp-group-line"><label>Distribution<select data-round-select>${rounds.map(r=>`<option value="${esc(r.id)}" ${r===activeRound?'selected':''}>${esc(r.name)} · ${esc(r.teamName)} · ${esc(r.createdAt.slice(0,10))}</option>`).join('')}</select></label><button type="button" data-round-reload>Refresh status</button></div><div data-round-tracking></div>`:'<p>No distribution has been published yet.</p>'}`;
    for(const button of panel.querySelectorAll('[data-open-round-draft]'))button.onclick=()=>run(async()=>{
      const draft=drafts.find(entry=>entry.id===button.dataset.openRoundDraft);
      if(app.roundDraft?.id===draft.id){details.open=true;return;}
      app.loadRoundDraft(draft);await renderGroups();
    });
    const details=panel.querySelector('[data-round-create]');
    details.ontoggle=()=>{app.roundCreateOpen=details.open;};
    const form=panel.querySelector('[data-round-form]');
    if(form) {
      const previewNode=panel.querySelector('[data-round-preview]');
      const seasonNode=form.querySelector('[data-round-seasons]');
      let seasonList=[...(app.roundSeasonList??[])],formRevision=0;
      const recipientRows=[...form.querySelectorAll('[data-round-member]')];
      for(const row of recipientRows){
        const saved=app.roundExceptions?.[row.dataset.roundMember];
        if(!saved)continue;
        row.querySelector('[data-include]').checked=!saved.excluded;
        row.querySelector('[data-skip-seasons]').checked=Boolean(saved.skipSeasons);
        for(const input of row.querySelectorAll('[data-override]'))input.value=saved[input.dataset.override]??'';
      }
      const remember=()=>{
        app.roundName=form.elements.roundName.value;
        app.roundAmounts=Object.fromEntries(['xp','tp','dp'].map(k=>[k,form.elements[k].value]));
        app.roundSeasonList=seasonList;
        app.roundExceptions=Object.fromEntries(recipientRows.map(tr=>[tr.dataset.roundMember,{excluded:!tr.querySelector('[data-include]').checked,skipSeasons:tr.querySelector('[data-skip-seasons]').checked,...Object.fromEntries([...tr.querySelectorAll('[data-override]')].map(input=>[input.dataset.override,input.value]))}]));
      };
      const currentAwards=()=>Object.fromEntries(team.members.filter(member=>app.awardDrafts?.has(member.uuid)).map(member=>[member.uuid,app.awardDrafts.get(member.uuid)]));
      const draftOptions=()=>({id:app.roundDraft?.id,revision:app.roundDraft?.revision,teamId:team.id,name:app.roundName,amounts:app.roundAmounts,seasonList,exceptions:app.roundExceptions,awards:currentAwards()});
      const persistDraft=async()=>{
        app.roundDraft=await saveRoundDraft(draftOptions());
        panel.querySelector('[data-round-drafts]').replaceChildren(...[
          ...Array.from(panel.querySelectorAll('[data-open-round-draft]')).filter(button=>button.dataset.openRoundDraft!==app.roundDraft.id).map(button=>button.parentElement),
          draftRow(app.roundDraft)
        ]);
      };
      const clearPreview=()=>{formRevision++;previewNode.replaceChildren();remember();};
      const renderSeasons=()=>{
        seasonNode.innerHTML=seasonList.map((season,i)=>`<button type="button" data-remove-round-season="${i}" title="Remove reward">${esc(season)} ×</button>`).join(' ')||'None';
        for(const button of seasonNode.querySelectorAll('button'))button.onclick=()=>{seasonList.splice(Number(button.dataset.removeRoundSeason),1);clearPreview();renderSeasons();};
      };
      renderSeasons();
      form.oninput=clearPreview;
      form.elements.team.onchange=()=>{remember();app.roundDraft=null;app.roundExceptions={};app.roundTeamId=form.elements.team.value;void run(renderGroups);};
      form.querySelector('[data-save-round-draft]').onclick=()=>run(async()=>{remember();await persistDraft();ui.notifications.info('Distribution saved as an unpublished draft.');});
      form.querySelector('[data-round-season-add]').onclick=()=>{if(seasonList.length<100)seasonList.push(form.querySelector('[data-round-season]').value);clearPreview();renderSeasons();};
      form.onsubmit=event=>{
        event.preventDefault();remember();
        const revision=++formRevision;
        void run(async()=>{
          const preview=await previewManagerRound({...draftOptions(),isDirty});
          await persistDraft();
          if(formRevision!==revision||!panel.contains(form))return;
          const included=preview.rows.filter(r=>r.included);
          previewNode.innerHTML='<h4>Publication preview</h4>'+roundTable(preview.rows.map(r=>({...r,status:r.included?r.error?'Blocked':'Ready':'Excluded',detail:r.included?r.error:''})))+`<button type="button" data-round-publish ${!included.length||included.some(r=>r.error)?'disabled':''}>Publish to ${included.length} character(s)</button>`;
          const publishButton=previewNode.querySelector('[data-round-publish]');
          const backupChoice=document.createElement('label');
          backupChoice.innerHTML='<input type="checkbox" data-round-backup checked> Back up included characters and their private dossiers before sending';
          publishButton.before(backupChoice);
          publishButton.onclick=()=>run(async()=>{
            if(formRevision!==revision)return;
            const draft=app.roundDraft;
            const round=await createManagerRound(preview,{backup:backupChoice.querySelector('input').checked,draft});
            for(const row of round.rows)app.awardDrafts?.delete(row.uuid);
            app.managerRoundId=round.id;app.roundDraft=null;app.roundCreateOpen=false;app.roundName='';app.roundAmounts=null;app.roundSeasonList=[];app.roundExceptions={};
            try{await markRoundDraftPublished(draft,round);}catch(error){ui.notifications.warn(error.message);}
            try{await resumeManagerRound(round.id,{isDirty});}finally{await renderGroups();}
          });
        });
      };
    }
    if(activeRound) {
      const tracking=panel.querySelector('[data-round-tracking]');
      panel.querySelector('[data-round-select]').onchange=event=>{app.managerRoundId=event.target.value;void run(renderGroups);};
      panel.querySelector('[data-round-reload]').onclick=()=>run(async()=>{await loadTracking();});
      async function loadTracking(){
        const round=await trackManagerRound(activeRound.id);
        const canCancel=round.rows.some(row=>!['Applied','Cancelled'].includes(row.status));
        const recoverable=round.rows.filter(row=>row.backupId);
        const backupPanel=round.backup?.state==='ready'?`<details><summary>Pre-distribution backups (${recoverable.length})</summary><p>Saved ${esc(round.backup.at)} in the private DM compendium. Restore one character at a time; this replaces later character changes, not just rewards.</p><label>Character<select data-backup-character>${recoverable.map(row=>`<option value="${esc(row.uuid)}">${esc(row.name)}</option>`).join('')}</select></label><div class="kp-group-line"><button type="button" data-export-round-backup>Export backup JSON</button><button type="button" data-restore-round-backup>Preview restoration</button></div></details>`:round.backup?'<p>Backup pending. No rewards will be sent until all backups are verified.</p>':'';
        tracking.innerHTML=backupPanel+roundTable(round.rows,true)+'<div class="kp-group-line">'+(!round.cancellation&&round.rows.some(row=>!row.publishedAt&&!row.closedAs&&row.status!=='Cancelled')?'<button type="button" data-round-resume>Resume sending</button>':'')+(canCancel?`<button type="button" data-round-cancel>${round.cancellation?'Resume cancellation':'Cancel distribution'}</button>`:'')+'</div>';
        const backupActor=()=>tracking.querySelector('[data-backup-character]').value;
        tracking.querySelector('[data-export-round-backup]')?.addEventListener('click',()=>run(()=>exportRoundBackup(round.id,backupActor())));
        tracking.querySelector('[data-restore-round-backup]')?.addEventListener('click',()=>run(async()=>{
          const uuid=backupActor();
          if(isDirty(uuid))throw new Error('Save or reload unsaved edits before restoring.');
          const review=await roundRestorePlan(round.id,uuid),row=round.rows.find(item=>item.uuid===uuid),plan=review.plan;
          if(await foundry.applications.api.DialogV2.confirm({window:{title:'Restore pre-distribution character'},content:`<p>Restore <strong>${esc(row.name)}</strong> to the snapshot before ${esc(round.name)} (${esc(plan.target.at)})?</p><p>Changes made to the sheet or private progression after that date will be replaced. The current character is saved before restoration. Other members are unaffected.</p><ul>${plan.changes.slice(0,20).map(change=>'<li>'+esc(change)+'</li>').join('')||'<li>No native value differences detected.</li>'}</ul>${plan.changes.length>20?`<p>${plan.changes.length-20} further differences.</p>`:''}`,yes:{label:'Restore character'},no:{label:'Keep current character',default:true}})!==true)return;
          try{await restoreRoundCharacter(review);ui.notifications.info('Pre-distribution character reference restored.');}finally{await loadTracking();}
        }));
        tracking.querySelector('[data-round-resume]')?.addEventListener('click',()=>run(async()=>{try{await resumeManagerRound(round.id,{isDirty});}finally{await loadTracking();}}));
        tracking.querySelector('[data-round-cancel]')?.addEventListener('click',()=>run(async()=>{
          if(!round.cancellation&&await foundry.applications.api.DialogV2.confirm({window:{title:'Cancel team distribution'},content:`<p>Cancel ${esc(round.name)} for all recipients whose progression is still pending? Their remaining points, seasonal rewards and unprocessed requests will be cleared. Applied progression stays in place. The round stays in history.</p>`,yes:{label:'Cancel distribution'},no:{label:'Keep distribution',default:true}})!==true)return;
          try{await cancelManagerRound(round.id,{isDirty});}finally{await loadTracking();}
        }));
        for(const button of tracking.querySelectorAll('[data-open-round-actor]'))button.onclick=()=>run(async()=>{
          const actor=groupActors().find(a=>a.uuid===button.dataset.openRoundActor);
          if(!actor)throw new Error('This character is no longer available.');
          if(app.downtimeEditor?.dirty)throw new Error('Save or close the private downtime editor first.');
          app.actorId=actor.id;
          if(!app.characterTeams?.find(team=>team.id===app.characterTeamId)?.members.some(member=>member.uuid===actor.uuid))app.characterTeamId='';
          app.filters.category='';app.screen='summary';app.managerMode='character';await app.refresh();
        });
      }
      await loadTracking();
    }
  }
  function draftRow(draft){
    const row=document.createElement('p'),button=document.createElement('button');
    button.type='button';button.dataset.openRoundDraft=draft.id;button.textContent=draft.name+' · '+draft.teamName+' · Draft';
    button.onclick=()=>{panel.querySelector('[data-round-create]').open=true;};row.append(button);return row;
  }
  function roundTable(rows,links=false) {
    return '<div class="kp-group-table"><table><thead><tr><th>Character</th><th>XP</th><th>TP</th><th>DP</th><th>Season rewards</th><th>Awards</th><th>Status</th></tr></thead><tbody>'+rows.map(r=>`<tr><td>${links?`<button type="button" data-open-round-actor="${esc(r.uuid)}">${esc(r.name)}</button>`:esc(r.name)}</td><td>${esc(r.amounts.xp)}</td><td>${esc(r.amounts.tp)}</td><td>${esc(r.amounts.dp)}</td><td><div class="kp-season-inline">${esc(r.seasons.join(' · ')||'—')}</div></td><td>${esc((r.rewards??[]).map(awardText).join(' · ')||'—')}</td><td><strong>${esc(r.status)}</strong>${r.detail?`<br><small>${esc(r.detail)}</small>`:''}</td></tr>`).join('')+'</tbody></table></div>';
  }
  async function run(operation) {
    if(app.managerGroupsBusy)return;
    app.managerGroupsBusy=true;root.inert=true;
    try {await operation();}
    catch(error){showError(error);}
    finally{root.inert=false;app.managerGroupsBusy=false;}
  }
  function showError(error){
    ui.notifications.error(error.message);
    panel.querySelector('[role=alert]')?.remove();
    const p=document.createElement('p');p.className='kp-warning';p.setAttribute('role','alert');p.textContent=error.message;panel.prepend(p);
  }
  async function showMode(){
    const isCharacter=app.managerMode==='character';
    const isMaintenance=app.managerMode==='maintenance';
    const characterPanel=individual.querySelector('.kp-player-panel'),maintenance=individual.querySelector('[data-screen=maintenance]');
    if(characterPanel)characterPanel.hidden=!isCharacter;
    if(maintenance)maintenance.hidden=!isMaintenance;
    panel.hidden=isCharacter||isMaintenance;individual.hidden=!panel.hidden;
    for(const button of nav.children)button.setAttribute('aria-pressed',String(button.dataset.managerMode===app.managerMode));
    if(!panel.hidden)await renderGroups();
  }
  for(const button of nav.children)button.onclick=()=>run(async()=>{
    const previous=app.managerMode;app.managerMode=button.dataset.managerMode;
    if(previous==='rounds'&&app.managerMode==='character'&&app.roundDraft){await app.refresh();return;}
    await showMode();
  });
  try{await showMode();}catch(error){showError(error);}
}
