import {build} from 'esbuild';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {challenge,challenges} from './src/engine.js';
import {bakeOpeningTerrain} from './src/opening.js';
const terrain=Object.fromEntries(challenges.map(([id])=>[id,bakeOpeningTerrain(challenge(id))]));
const prep=await build({entryPoints:['src/bake-worker.js'],bundle:true,format:'iife',target:'es2022',minify:true,write:false});
const scripts=await build({define:{BAKE_SOURCE:JSON.stringify(prep.outputFiles[0].text),OPENING_TERRAIN:JSON.stringify(terrain)},entryPoints:['src/app.js'],bundle:true,format:'iife',target:'es2022',minify:true,write:false,loader:{'.webp':'dataurl'}});
const js=scripts.outputFiles[0].text.replaceAll('</script','<\\/script');
const css=await readFile('src/style.css','utf8');
const html=(await readFile('src/page.html','utf8')).replace('/*CSS*/',()=>css).replace('/*CODE*/',()=>js);
await mkdir('dist',{recursive:true});
await writeFile('dist/benchmark.html',await readFile('benchmarks/launcher.html'));
await writeFile('dist/index.html',html+'\n<!--\n'+await readFile('node_modules/three/LICENSE','utf8')+'\n-->\n');
console.log('Built standalone game, '+(Buffer.byteLength(html)/1048576).toFixed(2)+' MiB');
const license=await readFile('node_modules/three/LICENSE','utf8');
await build({
  entryPoints:['server.mjs'],bundle:true,format:'esm',target:'node24',platform:'node',
  define:{BUNDLED_GAME:'true'},outfile:'dist/server.mjs',minify:true,
  banner:{js:'/*\n'+license+'\n*/'}
});
