import test from "node:test";
import assert from "node:assert/strict";
import {Script} from "node:vm";
import {renderOscillator,solveOscillator} from "./oscillator.mjs";

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8*Math.max(1,Math.abs(a),Math.abs(b)),a+" ≠ "+b);

test("hanging equilibrium has nonzero spring energy but no motion or restoring force",()=>{
  const s=solveOscillator({mass:2,stiffness:100,vertical:1,displacement:0,g:10});
  const m=s.at(s.period/4);
  near(m.extension,.2);near(m.elasticForce,-20);near(m.net,0);
  near(m.elastic,2);near(m.gravitational,-4);near(m.energy,0);
  assert.throws(()=>solveOscillator({mass:2,stiffness:100,length:.1,displacement:.3}),/零长度/);
});

test("as the spring moves, both energy references and Newton's second law remain consistent",()=>{
  for(const mass of [.25,1,4])for(const stiffness of [12,100,320])for(const vertical of [0,1])
    for(const displacement of [-.2,0,.07])for(const velocity of [-2,0,1.7]){
      const p={mass,stiffness,displacement,velocity,vertical,g:9.81},s=solveOscillator(p);
      near(s.at(s.period).x,displacement);near(s.at(s.period).v,velocity);
      near(s.at(s.firstBalance).x,0);near(s.at(s.firstTurn).v,0);
      const minimum=-.5*stiffness*s.equilibrium**2;
      for(let i=0;i<=80;i++){
        const m=s.at(i*s.end/80);
        near(m.kinetic+m.effective,m.energy);
        near(m.elastic+m.gravitational,m.effective+minimum);
        near(m.net,m.elasticForce+vertical*mass*p.g);
        near(m.net,mass*m.a);
      }
    }
});

test("the motion frame uses only self-contained code and retains both energy definitions",()=>{
  const html=renderOscillator({parameters:{mass:1,stiffness:50,displacement:.1}});
  new Script(html.match(/<script>([\s\S]+)<\/script>/)[1]);
  for(const word of ["平衡位置","原长处","弹性势能","重力势能","相对势能","learning:cue-result"])assert.ok(html.includes(word));
});
