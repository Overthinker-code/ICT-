import { readingText } from "./reading-text.mjs";
// Each ribbon carries one value vector, scaled by its cell in the selected row.
const ice="#eaf6ff",dim="#a6c3d8",mint="#70ebce",gold="#ffca87",sky="#88bdff";
const percent=w=>(w*100).toFixed(1)+"%";
const pair=a=>a.map(x=>x.toFixed(2)).join("  ");
export function attentionFlow({svg,svgNode,queries,keys,matrix,s,select}){
  const {row,column,head,mode,mask}=s;
  const current=matrix[row];
  const accent=mode===2?sky:mint;
  svg.setAttribute("viewBox","0 0 760 448");
  svg.setAttribute("role","group");
  const add=(tag,attrs,t,parent=svg)=>svgNode(parent,tag,attrs,t);
  const label=(x,y,t,c=ice,size=16,parent,limit=0)=>{
    const n=add("text",{x,y,fill:c,"font-size":size,"text-anchor":"middle"},t,parent);
    if(limit&&Array.from(t).reduce((a,k)=>a+(k.charCodeAt(0)>255?1:.55),0)*size>limit){
      n.setAttribute("textLength",limit);n.setAttribute("lengthAdjust","spacingAndGlyphs");
    }
  };
  function button(name,id,active,fn){
    const g=add("g",{role:"button",tabindex:0,"aria-pressed":active,"aria-label":name,"data-key":id,class:"flow-cell"});
    g.onclick=fn;
    g.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();fn()}};
    return g;
  }
  const cy=i=>104+i*52,cx=j=>165+j*63;
  function ribbon(x,y,X,Y,w,color,phase){
    const path={d:"M"+x+" "+y+" C"+(x+(X-x)*.48)+" "+y+" "+(x+(X-x)*.52)+" "+Y+" "+X+" "+Y,fill:"none",stroke:color};
    add("path",{...path,"stroke-width":2+24*w,opacity:.23});
    add("path",{...path,"stroke-width":1.2+2*w,opacity:.7});
    add("path",{...path,class:"flow-packet","stroke-width":2+3*w,"stroke-linecap":"round",pathLength:100,style:"--phase:"+phase});
  }
  label(68,34,"查询 Q",dim);label(260,34,"注意力矩阵   /   头 "+(head+1),accent,17);
  label(482,34,"值向量 V",dim);label(685,34,"加权求和",dim);
  label(68,62,mode?"右移译文":"源句",accent,14);
  const alert=j=>mode===1&&j>row;
  keys.forEach((k,j)=>{
    const w=current.weights[j],y=cy(j),c=alert(j)?gold:accent;
    label(cx(j),64,k,c,15,svg,57);
    if(w){
      ribbon(387,cy(row),430,y,w,c,.25);
      ribbon(534,y,632,182,w,c,.52);
    }
    const g=button("查看 "+k+" 的贡献","v"+j,column===j,()=>select(row,j));
    add("rect",{x:430,y:y-21,width:104,height:42,rx:8,fill:"#152f43",stroke:column===j?gold:"#416076"},null,g);
    label(482,y-3,k,w?c:dim,15,g,95);
    label(482,y+14,pair(current.V[j]),w?ice:dim,13,g);

  });
  matrix.forEach((line,i)=>{
    const y=cy(i),g=button("选择查询 "+queries[i],"q"+i,i===row,()=>select(i,column));
    add("rect",{x:14,y:y-20,width:94,height:40,rx:10,fill:i===row?accent:"#163448",stroke:i===row?accent:"#3e5d70"},null,g);
    label(61,y+6,queries[i],i===row?"#0d3241":ice,17,g,84);
    if(i===row)ribbon(108,y,134,y,.27,accent,0);
    line.weights.forEach((w,j)=>{
      const x=cx(j),blocked=!Number.isFinite(line.scores[j]),chosen=i===row&&j===column;
      const cell=button("第"+(i+1)+"行第"+(j+1)+"列 "+(blocked?"已屏蔽":percent(w)),"a"+i+j,chosen,()=>select(i,j));
      const c=mode===1&&j>i&&!mask?gold:accent;
      add("rect",{x:x-29,y:y-23,width:58,height:46,rx:6,fill:blocked?"#112637":c,"fill-opacity":blocked?1:.09+.91*Math.sqrt(w),stroke:chosen?gold:i===row?c:"#385268","stroke-width":chosen?3:1},null,cell);
      label(x,y+5,blocked?"0%":percent(w),blocked?dim:w>.23?"#0a2636":ice,15,cell);
    });
  });
  add("rect",{x:632,y:135,width:106,height:94,rx:14,stroke:accent,fill:"#102e41"});
  label(685,163,"Σ αⱼ Vⱼ",accent,17);
  current.value.forEach((n,k)=>{
    label(685,189+k*24,readingText(n),ice,18);
  });
  const blocked=!Number.isFinite(current.scores[column]),w=current.weights[column];
  add("rect",{x:14,y:302,width:732,height:126,rx:14,fill:"#091e30","fill-opacity":.8});
  label(118,332,"Q  ·  "+queries[row],mint,17);
  label(305,332,"K  ·  "+keys[column],sky,17);
  label(486,332,blocked?"掩码后得分":"点积 / √2",dim);
  label(650,332,"归一化权重",gold);
  [pair(current.query),"·",pair(current.K[column]),"→",blocked?"−∞":readingText(current.scores[column]),"→",percent(w)]
    .forEach((v,i)=>label([118,213,305,399,486,567,650][i],363,v,i%2?dim:ice,18));
  label(380,406,blocked?"未来列被屏蔽，当前输出不包含这个位置的信息。":
    "第 "+(column+1)+" 列贡献     "+percent(w)+"   ×   [ "+pair(current.V[column])+" ]    =    [ "+pair(current.V[column].map(x=>x*w))+" ]",gold,16);
}
