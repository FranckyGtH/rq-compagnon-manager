import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const base=dirname(fileURLToPath(import.meta.url)),out=resolve(base,'../outputs'),target=resolve(out,'companion-manager');
mkdirSync(resolve(target,'scripts'),{recursive:true});mkdirSync(resolve(target,'docs'),{recursive:true});
mkdirSync(resolve(target,'icons'),{recursive:true});
const manifest={id:'companion-manager',title:'RQ compagnon Manager',description:'RuneQuest Glorantha progression managers, team distributions and private DM dossiers.',version:'0.18.11',authors:[{name:'Projet Glorantha'}],compatibility:{minimum:'14.367',verified:'14.367',maximum:'14.367'},relationships:{systems:[{id:'rqg',type:'system',compatibility:{minimum:'6.1.1',maximum:'6.1.1'}}]},esmodules:['scripts/main.mjs']};
manifest.url='https://github.com/FranckyGtH/rq-compagnon-manager';
if(process.env.RQ_LOCAL_PACKAGE!=='1') {
  manifest.manifest=manifest.url+'/releases/latest/download/module.json';
  manifest.download=manifest.url+'/releases/download/v'+manifest.version+'/RQ_Compagnon_Manager_Module_v'+manifest.version+'.zip';
}
writeFileSync(resolve(target,'module.json'),JSON.stringify(manifest,null,2)+'\n');
for(const role of ['dm','pc'])for(const ext of ['svg','png'])copyFileSync(resolve(base,`../assets/icons/compagnon-${role}.${ext}`),resolve(target,`icons/compagnon-${role}.${ext}`));
copyFileSync(resolve(out,'Installation_RQ_Compagnon_Manager_v0.18.11.md'),resolve(target,'docs/installation-v0.18.11.md'));
copyFileSync(resolve(base,'package-main.mjs'),resolve(target,'scripts/main.mjs'));
for(const role of ['DM','PC']) {
  const version=role==='DM'?'0.18.11':'0.18.11';
  const file=`RQ_Compagnon_Manager_${role}_v${version}.js`;
  const code=readFileSync(resolve(out,file),'utf8');
  new(Object.getPrototypeOf(async function(){}).constructor)(code);
  writeFileSync(resolve(target,`scripts/${role.toLowerCase()}.mjs`),`// Bundled standalone engine ${version}.\nexport async function launch() {\n${code}\n}\n`);
  copyFileSync(resolve(out,file),resolve(target,'docs',file));
}
for(const ext of ['md','html'])copyFileSync(resolve(out,`RQ_Compagnon_Manager_Guide_v0.18.11.${ext}`),resolve(target,`docs/guide.${ext}`));
console.log('Local module built: '+target);
