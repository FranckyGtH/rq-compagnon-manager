import { trainingStats } from './season-training.mjs';

export const reputationPath='system.background.reputation';

export function planAwards(actor,snapshot,awards,projected=new Map()) {
  const {ticks={},bonuses=[],reputation=0}=awards??{};
  const rewards=[],targets=new Map(projected);
  for(const [key,count] of Object.entries(ticks)){
    const stat=snapshot.characteristics?.[key];
    if(!Object.hasOwn(trainingStats,key)||!Number.isSafeInteger(count)||count<=0||!stat||!Number.isSafeInteger(stat.ticks)||stat.ticks+count>1000000)throw new Error('Invalid characteristic tick award.');
    rewards.push({name:trainingStats[key],amount:count,unit:'tick'});
  }
  const bonusIds=new Set(),baseTargets=new Map(projected),styleTargets=new Map();
  for(const {id,count} of bonuses){
    const row=snapshot.rows.find(item=>item.id===id);
    if(!row||!Number.isSafeInteger(count)||count<=0||bonusIds.has(id))throw new Error('Invalid or duplicate percentage award.');
    if(row.memberOfStyles?.length||row.combatStyle?.issues.length)throw new Error('Allocate the bonus to a valid combat style rather than its members.');
    bonusIds.add(id);
    const base=baseTargets.get(id)??{raw:row.raw,full:row.effective};
    const raw=base.raw+count;
    const modifier=row.raw>0&&row.effective>0?row.effective-row.raw:row.categoryBonus;
    const full=row.combatStyle?Math.max(0,raw+modifier):Number.isFinite(base.full)?base.full+count:null;
    targets.set(id,{raw,full});
    for(const memberId of row.combatStyle?.members??[]){
      const member=snapshot.rows.find(item=>item.id===memberId);
      const bonus=member.raw>0&&member.effective>0?member.effective-member.raw:member.categoryBonus;
      const memberRaw=full-bonus;
      if(!Number.isSafeInteger(memberRaw)||memberRaw<member.base)throw new Error('The bonus would put a combat style member below its base.');
      if(styleTargets.has(memberId)&&styleTargets.get(memberId)!==full)throw new Error('Combat styles sharing a skill require conflicting bonus values.');
      if(baseTargets.has(memberId)&&(snapshot.styles??[]).some(style=>style.id!==id&&style.members.includes(memberId)&&baseTargets.has(style.id)&&baseTargets.get(memberId).full!==full))throw new Error('This bonus conflicts with progression for another combat style.');
      styleTargets.set(memberId,full);
      targets.set(memberId,{raw:memberRaw,full});
    }
    rewards.push({name:row.name,amount:count,unit:'%'});
  }
  for(const pair of snapshot.pairs??[]){
    if(!pair.some(id=>bonusIds.has(id)))continue;
    if(pair.reduce((sum,id)=>sum+(baseTargets.get(id)?.raw??snapshot.rows.find(row=>row.id===id).raw),0)!==100)throw new Error('Linked runes must total 100% before awarding a bonus.');
    for(const id of pair){
      const other=pair.find(key=>key!==id);
      const value=(baseTargets.get(id)?.raw??snapshot.rows.find(row=>row.id===id).raw)+(bonuses.find(b=>b.id===id)?.count??0)-(bonuses.find(b=>b.id===other)?.count??0);
      if(value<0||value>100)throw new Error('A linked rune award would go outside 0–100%.');
      targets.set(id,{raw:value,full:value});
    }
  }
  for(const id of bonusIds){
    const {raw}=targets.get(id),row=snapshot.rows.find(item=>item.id===id);
    if(!Number.isSafeInteger(raw)||raw<0||row.type==='rune'&&raw>100)throw new Error('An award produces an invalid percentage.');
  }
  if(!Number.isSafeInteger(reputation))throw new Error('Enter a whole reputation bonus or penalty.');
  let reputationChange=null;
  if(reputation){
    const before=actor.system.background.reputation??null,after=(before??0)+reputation;
    if((before!==null&&!Number.isSafeInteger(before))||!Number.isSafeInteger(after)||after<0)throw new Error('The reputation change would produce an invalid score.');
    reputationChange={before,after};
    rewards.push({name:'Reputation',amount:reputation,unit:'%'});
  }
  return {targets,rewards,ticks,reputationChange,styleTargets};
}

export function awardText({name,amount,unit}) {
  return `${name} ${amount>0?'+':''}${amount}${unit==='%'?'%':amount===1?' tick':' ticks'}`;
}
