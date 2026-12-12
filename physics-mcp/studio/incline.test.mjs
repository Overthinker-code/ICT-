import test from "node:test";
import assert from "node:assert/strict";
import { Script } from "node:vm";
import { inclineModel,limitingAngle,renderIncline } from "./incline.mjs";

const base={mass:2,angle:20,force:0,direction:0,horizontal:0,velocity:0,g:10,duration:4,friction:.25,staticFriction:.45};
const run=changes=>inclineModel.solve({...base,...changes});
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+" ≠ "+y);

test("static friction adjusts, then switches to kinetic past the boundary",()=>{
  const theta=limitingAngle(base);
  close(theta,Math.atan(.45)*180/Math.PI);
  const held=run({}),balance=held.at(1);
  close(balance.frictionForce,20*Math.sin(Math.PI/9));
  close(balance.v,0);
  assert.ok(balance.frictionForce<balance.maxStatic);
  const limit=run({angle:theta});
  assert.ok(limit.critical);
  close(limit.at(1).frictionForce,limit.maxStatic);
  const moving=run({angle:theta+.01}).at(1);
  assert.ok(moving.v<0);close(moving.frictionForce,.25*moving.normal);
  assert.throws(()=>run({staticFriction:.12}),/静摩擦因数/);
});

test("a horizontal force changes support; losing contact removes friction",()=>{
  const a=run({angle:30,force:10,horizontal:1}),b=run({angle:30,force:10});
  close(a.normal,10*Math.sqrt(3)+5);close(b.normal,10*Math.sqrt(3));
  close(b.at(1).frictionForce,0);
  const lifted=run({force:26,direction:90,horizontal:1,angle:0}).at(2);
  close(lifted.height,6);close(lifted.normal,0);close(lifted.heat,0);
});

test("a block may settle or reverse at zero speed; account for dissipated energy across both legs",()=>{
  const fixed=run({velocity:2});
  close(fixed.at(4).v,0);close(fixed.at(4).x,fixed.stopPosition);
  const turn=run({velocity:4,angle:40});
  assert.ok(turn.at(turn.stopTime).frictionForce>0);
  assert.ok(turn.at(0).frictionForce<0&&turn.at(4).v<0);
  for(const angle of [0,20,64,85])for(const force of [0,6,22,39])for(const direction of [-75,0,40,90,180])
    for(const velocity of [-3,0,3]){
      const solution=run({angle,force,direction,velocity});
      for(let i=0;i<=80;i++){
        const t=i*.05,m=solution.at(t);
        close(m.v**2+(solution.lift*t)**2+m.heat,velocity**2+solution.drive*m.x+base.mass*solution.lift*m.height);
        assert.ok(m.normal>=0&&m.heat>=0&&m.frictionForce*m.v<=1e-8);
      }
    }
});

test("inclined-plane frame includes the reusable solver, interactive handles and plotting cues",()=>{
  const html=renderIncline({parameters:base});
  new Script(html.match(/<script>([\s\S]+)<\/script>/)[1]);
  for(const key of ["angle-handle","force-handle","timeline","resolve","friction","motion","learning:cue-result"])
    assert.ok(html.includes(key));
});
