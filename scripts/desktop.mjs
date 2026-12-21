import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
const {version}=JSON.parse(readFileSync('package.json','utf8'));
const cargo=JSON.parse(readFileSync('src-tauri/tauri.conf.json','utf8'));
if (version!==cargo.version) throw Error('Las versiones del proyecto y de Tauri no coinciden.');
const target=resolve(process.env.CARGO_TARGET_DIR || join(process.env.LOCALAPPDATA,'Trama-build','target'));
const result=spawnSync('cargo',['build','--release','--locked','--bin','trama'],{
  cwd:'src-tauri',stdio:'inherit', env:{...process.env,CARGO_TARGET_DIR:target}
});
if (result.error) throw result.error;
if (result.status!==0) process.exit(result.status || 1);
const file=join(target,'release','trama.exe');
if (process.argv[2]==='start') {
  const child=spawnSync(file,[],{stdio:'inherit'});
  if(child.error)throw child.error;
  process.exit(child.status || 0);
}
mkdirSync('dist',{recursive:true});
const dest=join('dist','Trama-Windows-'+version+'.exe');
copyFileSync(file,dest);
console.log(dest);
