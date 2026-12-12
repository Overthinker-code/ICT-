import test from "node:test";
import assert from "node:assert/strict";
import {unetShape,unetExamples,unetReadings} from "../labs/unet.mjs";
import {unetLesson} from "./unet.mjs";
import {conceptLab,buildConceptArtifact,readConceptScene,conceptLesson} from "./concept-lab.mjs";
import {deriveObservation} from "./scene-observation.mjs";

const q="用图解解释深度学习里 U-Net 的跳跃连接，逐层展示特征图尺寸怎么变，以及为什么要拼接。";

test("原问选中 U-Net 跳接，维度与画布分步一致",()=>{
  const lab=conceptLab(q);
  assert.equal(lab.kind,"unet");
  assert.deepEqual(lab.defaults,{...unetExamples[0],stage:6});
  assert.match(lab.opening,/同填充.*2015/);
  assert.match(lab.steps[0][2],/32×32×1024/);
  assert.deepEqual(conceptLesson(lab,"demo").steps.map(x=>x.actions[0].key),["skip","input","encoder","bridge","decoder","output"]);
  const scene=readConceptScene(buildConceptArtifact(lab).html);
  for(let stage=0;stage<=10;stage++){
    assert.deepEqual(unetReadings({...scene.defaults,stage}),deriveObservation(scene,{stage}));
  }
});

test("论文图一原版各层尺寸，中心裁剪后才拼接",()=>{
  assert.equal(unetLesson("原始论文的 U-Net 为什么输入 572×572，输出只有 388×388？").defaults.valid,1);
  const s=unetLesson("请按 2015 原版 U-Net 图解跳接和特征图尺寸").defaults;
  const t=unetShape(s);
  assert.deepEqual(t.map(x=>x.width),[572,568,280,136,64,28,52,100,196,388,388]);
  assert.deepEqual(t.map(x=>x.features),[1,64,128,256,512,1024,512,256,128,64,2]);
  assert.deepEqual(t.slice(6,10).map(x=>x.crop),[4,16,40,88]);
  assert.deepEqual(t.slice(6,10).map(x=>x.concatChannels),[1024,512,256,128]);
  assert.equal(unetReadings({...s,stage:10}).outputSide,388);
  assert.equal(unetReadings({...s,stage:5}).concatChannels,undefined);
});

test("逐层核对可变边长与通道，教学版不裁剪，无填充版差 184 格",()=>{
  for(const valid of [0,1])for(const base of [8,16,32,64,128]){
    for(let side=valid?188:32;side<=1050;side+=16){
      const t=unetShape({base,valid,side,channels:3,classes:5});
      assert.equal(t[10].width,side-184*valid);
      for(let i=1;i<5;i++){
        assert.equal(t[i].width/2,t[i+1].input);
        const d=t[10-i];
        assert.equal(d.up,d.source-2*d.crop);assert.equal(d.up,t[9-i].width*2);
        assert.equal(d.width,d.up-4*valid);
        assert.equal(d.concatChannels,2*t[i].features);
        assert.equal(d.first,d.up-2*valid);
        if(!valid)assert.equal(d.crop,0);
      }
    }
  }
});

test("显式尺寸与追问保留设置，未知结构和歧义退给模型",()=>{
  const lab=unetLesson("用图解解释 U-Net 输入 512×512×3、首层通道数 32、分割 4 类，各层尺寸怎么变？");
  assert.deepEqual(lab.defaults,{side:512,channels:3,classes:4,base:32,valid:0,stage:0});
  const next=unetLesson("那 D3 怎么拼接？",lab);
  assert.deepEqual(next.defaults,{...lab.defaults,stage:7});
  assert.match(next.steps[0][2],/128×128×256/);
  assert.equal(unetLesson("再把输入分辨率改为224×224",next).defaults.side,224);
  assert.equal(unetLesson("换成2015年论文的原版呢",lab).defaults.side,572);
  for(const other of ["U-Net++ 结构图","画一个 3D U-Net 讲一下特征维度","只用文字解释U-Net的跳跃连接",
    "U-Net 输入256×512时尺寸怎么变","Swin U-Net 架构图","讲讲 Attention U-Net 的跳接",
    "U-Net 输入尺寸315×315时怎么处理","U-Net 的反向传播和梯度怎么算","2015原论文 U-Net 输入512×512讲跳接",
    "解释 ResNet 的跳跃连接怎么拼接","用 U-Net 的跳跃连接写代码","那如果换成 Transformer 的输入呢"]){
    assert.equal(unetLesson(other,lab),null,other);
  }
});
