import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { listenForLook, sceneLook } from "./scene-look.mjs";

test("Only declared look ids can enter srcdoc", () => {
  for (const id of [null,"__proto__","toString","</script>",["print"]]) assert.equal(sceneLook(id),"mist");
  assert.equal(sceneLook("classic"),"classic");
  assert.equal(sceneLook("print"),"print");
});

test("The isolated scene repaints once per change and ignores unrelated senders", () => {
  const parent={}, dataset={theme:"ink"}, events=[];
  let receive;
  runInNewContext("("+listenForLook.toString()+")('classic')", {
    parent, Event, document:{documentElement:{dataset}},
    addEventListener(type, fn){ assert.equal(type,"message"); receive=fn; },
    dispatchEvent(e){ events.push(e.type); }
  });
  const send=(value,source=parent,type="learning:look")=>receive({source,data:{type,value}});
  send("print",{}); send("mist",parent,"learning:init"); send("custom");
  assert.deepEqual(dataset,{theme:"ink"});
  send("mist");send("mist");send("print");
  assert.deepEqual(dataset,{theme:"ink",look:"print"});
  send("classic");
  assert.deepEqual(dataset,{theme:"ink"});
  assert.deepEqual(events,Array(3).fill("huiyu:repaint"));
});
