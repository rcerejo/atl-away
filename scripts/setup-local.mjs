import {existsSync,mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
import {configureToolEnvironment} from './tool-environment.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
if(Number(process.versions.node.split('.')[0])<24){console.error('ATL / Away needs Node.js 24 or newer. Install Node 24 LTS, then run npm ci.');process.exit(1)}
const wrangler=path.join(root,'node_modules/wrangler/bin/wrangler.js');
if(!existsSync(wrangler)){console.error('Dependencies are missing. Run npm ci first.');process.exit(1)}
configureToolEnvironment(root);
const runtime=path.join(root,'.sites-runtime');mkdirSync(runtime,{recursive:true});
const config=path.join(runtime,'local-database.json');
writeFileSync(config,JSON.stringify({name:'atl-away-local-setup',compatibility_date:'2026-05-15',d1_databases:[{binding:'DB',database_name:'atl-away-local',database_id:'00000000-0000-4000-8000-000000000000',migrations_dir:path.join(root,'drizzle')}]},null,2));
console.log('Preparing your local flight workspace…');
const result=spawnSync(process.execPath,['--import',pathToFileURL(path.join(root,'scripts/sites-env.mjs')).href,wrangler,'d1','migrations','apply','DB','--local','--config',config,'--persist-to',path.join(root,'.wrangler/state')],{cwd:root,stdio:['ignore','inherit','inherit'],windowsHide:true,env:{...process.env,CI:'1'}});
if(result.error){console.error('Local database setup could not start:',result.error.message);process.exit(1)}
if(result.status!==0){console.error('Database setup failed. Check the error above, then run npm run setup again.');process.exit(result.status??1)}
console.log('Local workspace ready. No cloud account or API key is required.');
