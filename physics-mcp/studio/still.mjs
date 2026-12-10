import {spawn} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {models} from '../models.mjs';

const asset=fileURLToPath(new URL('bench.blend',import.meta.url));
const script=fileURLToPath(new URL('render_frame.py',import.meta.url));
let active=0;
const cache=new Map();
const previewable=new Set(['spring_launch','spring_rebound','spring_rebound_scaled']);
function execute(args,signal) {
  return new Promise((resolve,reject)=>{
    const child=spawn(process.env.HUIYU_BLENDER || process.env.WHATIF_BLENDER || 'blender',args,{stdio:'ignore',signal,windowsHide:true});
    const deadline=setTimeout(()=>child.kill('SIGKILL'),65000);
    child.once('error',e=>{clearTimeout(deadline);reject(e)});
    child.once('exit',(code,sig)=>{clearTimeout(deadline);if(code===0)resolve();else reject(Error(sig?'渲染被中止':'Blender 渲染失败'))});
  });
}
async function renderJPEG(spec,signal) {
  const dir=await mkdtemp(path.join(tmpdir(),'huiyu-blender-'));
  try{
    const input=path.join(dir,'frame.json'),out=path.join(dir,'frame.jpg');
    await writeFile(input,JSON.stringify(spec),{mode:0o600});
    await execute(['-b','--factory-startup','--disable-autoexec',asset,'-t','4','--python-exit-code','2','-P',script,'--',input,out],signal);
    const image=await readFile(out);
    if(image.length>950000||image[0]!==255||image[1]!==216)throw Error('无可用的渲染帧');
    return image;
  }finally{await rm(dir,{recursive:true,force:true}).catch(()=>{})}
}
function notice(result,text) {
  result.html=result.html.replace('</main>',()=>'<p style="padding:0 12px;font:12px system-ui;color:#49644e">'+text+'</p></main>');
}
export async function attachStudioFrame(result,args,extra={}) {
  const s=result.scene;
  if(!s||!result.html)return;
  if(!previewable.has(s.type)){
    result.studio={status:'interactive_only'};notice(result,'这个场景当前提供实时互动画布。');return;
  }
  const sim=models[s.type].solve({...s.parameters});const t=Number.isFinite(args.time)?Math.min(sim.end,Math.max(0,args.time)):0;
  const k=JSON.stringify([s.type,s.parameters,t]);
  let image=cache.get(k),cached=!!image;
  const started=performance.now(),p=sim.at(t),H=sim.launchHeight??s.parameters.height;
  if(!image){
    if(active>=1){result.studio={status:'busy'};notice(result,'另一帧正在渲染。这张画布可先操作，稍后可再次请求定帧。');return}
    active++;
    try{
      const spec={x:p.x,y:p.y,height:H,compression:s.parameters.compression||0,ball:s.type!=='spring_launch',
        extent:Math.max(.15,sim.at(sim.end).x),overview:t>0,
        trail:Array.from({length:t>0?81:0},(_,i)=>{const r=sim.at(t*i/80);return [r.x,r.y]})};
      image=await renderJPEG(spec,extra.signal);
      if(cache.size>=12)cache.delete(cache.keys().next().value);
      cache.set(k,image);
    }catch(err){
      if(extra.signal?.aborted)throw err;
      result.studio={status:err.code==='ENOENT'?'unavailable':'failed'};
      notice(result,err.code==='ENOENT'?'服务端尚未配置 Blender，当前显示实时三维或侧视图。':'本次定帧未完成，实时实验可以继续使用。');return;
    }finally{active--}
  }
  const elapsedMs=Math.round(performance.now()-started);
  result.studio={status:'ready',engine:'Blender Cycles',width:960,height:600,t,elapsedMs,cached};
  const unit=s.type==='spring_rebound_scaled'?' T':' s';
  const details='<details open><summary>Blender 渲染帧 · '+Number(t.toFixed(3))+unit+'</summary>'+
    '<img alt="当前请求题设和所选时刻的三维定帧" style="width:100%;height:auto;border-radius:5px;margin-top:6px" src="data:image/jpeg;base64,'+image.toString('base64')+'">'+
    '<small>定帧保留请求时的题设。拖动参数可在上方实时实验中对照。</small></details>';
  result.html=result.html.replace('</main>',()=>details+'</main>');
}
