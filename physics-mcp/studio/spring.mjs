import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
import {buildSync} from 'esbuild';
import {models} from '../models.mjs';

const source = name => new URL(name,import.meta.url);
const page = readFileSync(source('spring.html'),'utf8');
let program, asset;
export function renderSpring(scene, presentation) {
  const model=models[scene.type];
  program ??= buildSync({
    entryPoints:[fileURLToPath(source('spring-browser.mjs'))],bundle:true,write:false,
    minify:true,platform:'browser',target:['es2020'],format:'iife',globalName:'HuiyuSpring',legalComments:'inline',
  }).outputFiles[0].text;
  asset ??= gzipSync(readFileSync(source('bench.glb'))).toString('base64');
  const config={type:scene.type,title:model.title,assumption:model.assumption,fields:model.fields,metrics:model.metrics,
    presentation, parameters:scene.parameters, original:(scene.original?.parameters||scene.parameters)};
  const script=program+'\nconst defaultGravity=9.8;\nconst springModel={'+model.solve.toString()+'};\nHuiyuSpring.mount('+
    JSON.stringify(config).replaceAll('<','\\u003c')+',springModel.solve,"'+asset+'");';
  return page.replace('@@SCRIPT@@',()=>script.replace(/<\/script/gi,'<\\/script'));
}
