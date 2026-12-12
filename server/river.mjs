import { crossing } from "../labs/river.mjs";
export function riverLesson(q){
  if(!/船|游泳/.test(q)||!/渡河|过河|横渡|河宽|两岸|正对岸/.test(q)||
    /返|逆流而上|先.{0,12}再|可变|分段|不均匀|随时间|下游有|障碍|两船|相遇|同时出发|出发点以|指定|最省|油耗|救|极限速度|风速|逆风|变速|圆周|估计|靠岸速度|水速未知|问条件/.test(q))return;
  const s={boatSpeed:3,currentSpeed:2,riverWidth:120,heading:0,progress:0};
  const fields=[];
  const rest=q.replace(/\s/g,"").replace(/(静水中(?:船的?|划船)?速度|船速|船在静水中的速度|静水船速|水流(?:速(?:度)?)?|流速|水速|河宽|河面宽|两岸相距|河道宽)(?:为|是|=|约为)?(\d+(?:\.\d+)?)(米每秒|m\/s|米|m)/gi,(all,noun,v,unit)=>{
    const key=/宽|距/.test(noun)?"riverWidth":/水流|流速|水速/.test(noun)?"currentSpeed":"boatSpeed";
    if(fields.includes(key)||((key==="riverWidth")!==/^(米|m)$/.test(unit)))return all;
    fields.push(key);s[key]=Number(v);return "";
  });
  if(/[\d=+*/\-°]|[一二三四五六七八九十百半](?:米|倍|秒|分|度)|负|角度为|船头指向上游/.test(rest)||
     fields.length!==3&&(fields.length||/求|计算|多久|多长|多少/.test(q)))return;
  if(s.riverWidth<10||s.riverWidth>500||s.boatSpeed<.5||s.boatSpeed>12||s.currentSpeed<0||s.currentSpeed>12)return;
  const {boatSpeed:v,currentSpeed:u,riverWidth:w}=s;
  const r=crossing(s),short=crossing({...s,heading:r.best});
  if(r.best>85)return;
  const f=n=>Number(n.toPrecision(5));
  const faster=v>u,swimmer=/游泳/.test(q)&&!/船/.test(q);
  if(swimmer)return;
  return {kind:"river",title:"最快过河，还是走最短的路",defaults:s,input:{},
    quantities:{flight:{label:"渡河用时",unit:"s"},drift:{label:"沿岸偏移",unit:"m"},distance:{label:"实际航程",unit:"m"}},
    opening:(fields.length?"":"用一组可调的示例。")+"河宽 "+w+" m，船相对静水的速度为 "+v+" m/s，水流向右，流速 "+u+" m/s。假设水流均匀，船头方向和静水速率不变。最快用时 **"+f(r.flight)+" s**。"+
      (v===u?"船速等于流速，无法恰好抵达正对岸。":faster?"要走最短的 "+w+" m，船头应向上游偏约 "+f(r.best)+"°。":"水流更快，最短航程约为 "+f(short.distance)+" m。"),
    steps:[
      ["aim","把船速和水速相加","以正对岸为零度，向上游偏角 $\\theta$。沿岸速度是 $u-v\\sin\\theta$，过河分量是 $v\\cos\\theta$。拖动船头，绿色箭头表示船相对岸的速度。"],
      ["fast","把过河分量调到最大","过河时间 $t=d/(v\\cos\\theta)$。船头正对岸时，过河分量最大，用时最短。这时水流使船向下游偏 "+f(r.drift)+" m，实际航程为 "+f(r.distance)+" m。"],
      ["short","让实际航程尽量短",faster?"静水船速大于水速，令 $v\\sin\\theta=u$ 就能抵消水流。走直线抵达正对岸需要约 "+f(short.flight)+" s。":v===u?"要抵消水速，必须把船头完全指向上游，此时过河分量为零。航程可以无限接近河宽，但不能在有限时间内达到这个下界。":"水速大于静水船速，无法抵消水流。最小化沿岸偏移 $d(u-v\\sin\\theta)/(v\\cos\\theta)$，得 $\\sin\\theta=v/u$。向上游偏约 "+f(r.best)+"°，此时航程为 $du/v$。"]
    ]};
}
