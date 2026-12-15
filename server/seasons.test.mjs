import test from "node:test";
import assert from "node:assert/strict";
import { seasonsLesson } from "./seasons.mjs";
import { conceptLab,conceptLesson } from "./concept-lab.mjs";
import { ordinal, longitude, orbitalDay, seasonReading, terms } from "../labs/seasons.mjs";

test("season questions preserve latitude, date, tilt, and grade level without stealing other subjects",()=>{
  for(const [q,latitude,day,tilt=23.44] of [
    ["为什么有四季？想拖动地球看看南北半球的昼夜长短怎么变。",40,172],
    ["南北半球的季节为什么正相反？",40,172],
    ["地球不倾斜还会有春夏秋冬吗？",40,172,0],
    ["初2，冬至日南纬30度的正午太阳高度", -30,355],
    ["给7年级学生讲北极圈为什么有极昼和极夜",66.56,172],
    ["北纬66.5度附近为什么夏天晚上还有阳光？拖时间看看。",66.5,172],
    ["北纬40°在7月1日的白天有多长？",40,182],
    ["黄赤交角为30°，北极圈夏至昼长",60,172,30],
    ["北纬66°34′附近夏至有极昼吗？",66+34/60,172],
    ["冬至，武汉的正午太阳高度是多少？",30.6,355],
    ["What causes Earth's seasons?",40,172],
    ["普通人的视角说说极夜怎么回事",75,355],
  ]){
    const scene=conceptLab(q);
    assert.equal(scene?.kind,"seasons",q);
    assert.deepEqual(scene.defaults,{latitude,day,tilt},q);
    const keys=conceptLesson(scene,"lesson").steps.map(s=>s.actions[0].key);
    assert.equal(keys[0],"initial");
    assert.ok(keys.length>=4);
  }
  for(const q of ["只用两句话说说为什么会有四季，不要图。","四季豆怎么做？","月球有没有四季？","太阳高度一天变化","夏至几点日出","南半球的夏至在哪天？","地球公转速度怎么算？","地轴为什么倾斜？","为什么会日照金山","今天的太阳高度","北纬95度夏至昼长","2月29日北纬40°太阳高度","今年12月22日的太阳高度是多少？","黄赤交角为80度时有四季吗","南纬-20°春分昼长","武汉和伦敦冬至的昼长差多少？","我想听维瓦尔第的四季","夏天晚上植物还会进行光合作用吗？","为什么有日食和月食？","我想画出一天的气温曲线","夏季海陆风在白天为什么吹向陆地？"]) {
    assert.equal(seasonsLesson(q),null,q);
  }
});

test("follow-ups keep only specified existing parameters and resolve extreme latitude language",()=>{
  const lab=seasonsLesson("黄赤交角为20°，北纬25°冬至昼长");
  assert.deepEqual(seasonsLesson("那换到南半球看看呢？",lab).defaults,{day:355,latitude:-25,tilt:20});
  assert.deepEqual(seasonsLesson("再换成北纬55度呢",lab).defaults,{day:355,latitude:55,tilt:20});
  assert.equal(seasonsLesson("那月亮呢",lab),null);
  assert.match(seasonsLesson("北纬66.5度夏季为什么晚上还有阳光").opening,/0.06°.*折射/);
  assert.match(seasonsLesson("北纬40度夏至与冬至正午太阳高度相差多少").steps[1][2],/46.88°/);
});

test("calendar mapping is reversible and noon elevation, polar boundaries and hemisphere symmetry hold",()=>{
  assert.equal(ordinal(3,1),60);assert.equal(ordinal(2,29),null);
  for(let d=1;d<=365;d++)assert.equal(orbitalDay(longitude(d)),d);
  for(const {day} of terms)for(const latitude of [-90,-66.56,-40,0,23.44,40,66.56,90]){
    const north=seasonReading({day,latitude}),south=seasonReading({day,latitude:-latitude});
    if (Math.abs(latitude)===90 && (day===79||day===266))assert.equal(north.daylight,null);
    else assert.ok(Math.abs(north.daylight+south.daylight-24)<1e-6);
  }
  assert.equal(seasonReading({day:172,latitude:40}).noon,73.44);
  assert.equal(seasonReading({day:172,latitude:23.44}).noon,90);
  assert.equal(seasonReading({day:172,latitude:66.56}).daylight,24);
  assert.equal(seasonReading({day:355,latitude:66.56}).daylight,0);
  assert.equal(seasonReading({day:172,latitude:66.5}).midnight,-.06);
  assert.equal(seasonReading({day:355,latitude:80,tilt:0}).daylight,12);
});

test("independent minute-by-minute horizon crossing agrees to two minutes",()=>{
  const r=Math.PI/180;
  for(const day of [2,56,79,118,172,231,266,299,327,355]){
    for(const latitude of [-80,-53,-40,-1,0,18,33,51.5,66.5,67,88]){
      const {daylight,declination}=seasonReading({day,latitude});
      let above=0;
      for(let minute=0;minute<1440;minute++){
        const angle=(minute+.5-720)/4*r;
        const z=Math.sin(latitude*r)*Math.sin(declination*r)+Math.cos(latitude*r)*Math.cos(declination*r)*Math.cos(angle);
        above+=Number(z>0);
      }
      assert.ok(Math.abs(daylight*60-above)<2);
    }
  }
});

test("倾角归零与自转轴垂直轨道面均按全年等昼夜计算", () => {
  for (const q of [
    "保持公转并将地轴倾角调为零，忽略折射，比较北纬30°全年昼长。",
    "地球自转轴垂直轨道面以后北纬30度夏天还会昼长夜短吗？",
    "地轴倾角调为0，北纬30度昼长是多少？",
  ]) {
    const scene = conceptLab(q);
    assert.equal(scene?.defaults.tilt,0,q);
    assert.equal(scene.defaults.latitude,30);
    for (const {day} of terms) assert.equal(seasonReading({...scene.defaults,day}).daylight,12);
    assert.match(scene.opening,/12小时/);
  }
  assert.equal(seasonsLesson("地轴倾角调为20度，北纬30度夏至昼长")?.defaults.tilt,20);
});
