import assert from "node:assert/strict";
import test from "node:test";
import {Script} from "node:vm";
import {models} from "./models.mjs";
import {jetLayout,trackPick,renderTrack} from "./track-view.mjs";
import {springWire,instrument} from "./studio/diagrams.mjs";

const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+" != "+y);

test("水柱由实测射程和落差反推，正常比例保持等尺，反向出水镜像",()=>{
  for(const [h,d] of [[1.3,2],[2.5,3],[1,2],[.0001,1000],[1000,.0001]]){
    const layouts=[-1,1].map(direction=>{
      const sol=models.water_jet.solve({height:h,range:d,area:.001,direction});
      const layout=jetLayout(h,d,direction,false);
      const [x0,y0]=layout.point(sol.at(0)),[x1,y1]=layout.point(sol.at(sol.end));
      close(x0,layout.source);close(y0,layout.top);
      close(x1,layout.end);close(y1,layout.ground);
      assert.equal(Math.sign(x1-x0),direction);
      assert.ok(Math.abs(x1-x0)>=96-1e-7 && y1-y0>=54-1e-7);
      if(h>=1&&h<10){
        assert.equal(layout.separate,false);
        close((y1-y0)/h,Math.abs(x1-x0)/d);
      }else assert.equal(layout.separate,true);
      const [x,y]=layout.point(sol.at(sol.end/2));
      close(x,(x0+x1)/2);close(y,y0+(y1-y0)/4);
      return layout;
    });
    close(layouts[0].source+layouts[1].source,440);
    close(layouts[0].end+layouts[1].end,440);
  }
  assert.equal(jetLayout(1,2,1,true).separate,true);
});

test("半圆轨道拖动在折返点前后选对运动段，事件靠近时精确吸附",()=>{
  const samples=[0,1,2,3,4].map(t=>({t,x:t<=2?t*44:(4-t)*44,y:0,event:t%2===0}));
  for(const [t,x,expected] of [[0,1,0],[0,48,1],[1,84,2],[2,44,3],[3,2,4]]){
    assert.equal(trackPick(samples,x,0,t,2),expected);
  }
  assert.equal(trackPick(samples.slice(0,3),84,0,0,null),2);
});

test("弹簧压缩与伸长保持圈数和端点不变，轨道上的标签仅作为文本插入",()=>{
  for(const length of [36,90,132.6,240]){
    const d=springWire(12,40,length,6);
    assert.equal(d.match(/c/g).length,36);
    assert.ok(d.startsWith("M12 40h"));
    assert.equal(Number(d.split("H").at(-1)),12+length);
    assert.doesNotMatch(d,/NaN|Infinity/);
  }
  const scene={type:"spring_vertical_track",parameters:{energyRatio:2},source:{landmarks:{entry:"<B>"}}};
  const html=renderTrack(scene);
  assert.doesNotMatch(html,/<B>/);
  new Script(html.match(/<script>([\s\S]+)<\/script>/)[1]);
});

test("碰撞图中的点质量映射到车头，接触时车头相切，拖动以车中心为准",()=>{
  const node=()=>({children:[],attrs:{},append(n){this.children.push(n);},replaceChildren(){this.children=[];},
    setAttribute(k,v){this.attrs[k]=String(v);},getAttribute(k){return this.attrs[k];}});
  const svg=node(),context={document:{createElementNS:node}};
  const lab=new Script("("+instrument+")(svg)").runInNewContext({...context,svg});
  const model=models.collision_1d.solve({m1:1,m2:1.5,u1:3,u2:-1,gap:4,restitution:.8});
  const times=[0,model.events[0].t,model.end],samples=times.map(t=>({...model.at(t),t}));
  const at=t=>lab.carts(model.at(t),samples,model,t);
  const start=at(0),track=svg.children[0];
  close(start.b-start.a-36,4*start.scale);
  const touch=at(times[1]);
  close(touch.b-touch.a,36);
  const end=at(model.end);
  assert.ok(end.b-end.a>36);
  assert.equal(svg.children[0],track);
});
