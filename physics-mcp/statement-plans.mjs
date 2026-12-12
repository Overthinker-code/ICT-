import { springRampIntent, springRampRequest } from "./spring-ramp-source.mjs";
import { springRampType } from "./spring-ramp.mjs";

const number = "([+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+))";
const read = (text, expression) => {
  const value = text.match(new RegExp(expression, "i"))?.[1];
  return value === undefined ? undefined : Number(value);
};

function normalized(text) {
  return String(text ?? "").normalize("NFKC").replaceAll("−","-")
    .replace(/\\(?:mathrm|text)\{([^{}]+)\}/g,"$1").replace(/[\s$]/g,"")
    // Put the negation beside the verb before testing for an attached spring.
    .replace(/(?:并)?(?:不|未|没有)(?:和|与|跟)(轻质?弹簧|弹簧|物块|滑块|木块|物体)(?:相连|连接|固定在一起)/g,"与$1不相连");
}

export function springStaticCoefficient(statement) {
  return read(normalized(statement),"(?:静摩擦(?:因数|系数)(?:μ_?[s静])?|μ_?[s静])(?:为|=|:|取)?"+number);
}

function springAtRest(q) {
  return /(?:由|从)静止(?:状态)?(?:开始|出发|释放|放开)|静止(?:状态)?(?:下|后)?(?:释放|放开)|初始静止|初始时静止|初速(?:度)?(?:为|=|是)(?:零|0(?:\.0+)?(?![\d.]))/.test(q);
}

export function springConflict(statement) {
  const q=normalized(statement);
  if(/(?:初速(?:度)?|v_?0)(?:为|=|是)?(?!零|0(?:\.0+)?(?![\d.]))[+-]?(?:\d|\.\d)|(?:给|施加|具有|带着|一定的).{0,6}初速|向[左右](?:运动|滑行)直至静止|以(?!0(?:\.0+)?m\/s)[\d.]+m\/s(?![\d^])/.test(q))return "当前模型只支持从静止释放，请核对初速度。";
  if(/(?:两|二|2)(?:个|只|块)?(?:物块|木块|滑块|物体|小物块)|两根弹簧|水平外力|推力|拉力|恒力|(?:木块|物块|滑块|物体).{0,6}弹簧(?:相连|连接|固定在一起)|弹簧(?:与|和|跟)(?:木块|物块|滑块|物体)(?:相连|连接|固定在一起)|弹簧.{0,4}(?:连接|拴着)(?:木块|物块|滑块)/.test(q))
    return "请确认只有一个物块，弹簧只推不拉，释放后没有额外的水平外力。";
  if(/静摩擦力(?:为|=|是|取|:)?[\d.]|(?:静摩擦(?:系数|因数)|μ_?[s静])/.test(q) && springStaticCoefficient(q)===undefined)
    return "请核对最大静摩擦力和静摩擦因数，不能用动摩擦因数直接替代。";
}

// A coefficient alone says nothing about which part of the track it covers.
export function springSurface(statement) {
  const q=normalized(statement);
  const transition=/(?:离开弹簧|分离|(?:恢复|回到|到达)?原长(?:处|位置|点)?)(?:之?后|时|起|开始)?[,。]?(?:才|立即|恰好|刚好|就|开始|随即|紧接着|物块|木块|滑块)*(?:(?:进入|滑入|滑上|转入)[^。]{0,22}(?:粗糙|摩擦)|开始粗糙|才粗糙|变为粗糙|开始有摩擦|开始受到摩擦)/.test(q)
    || /(?:原长|离开弹簧|分离)(?:之?后|时|处|起)(?:才|恰|刚|开始|恰好|立即|就)*(?:粗糙|(?:进入|滑入)粗糙|有摩擦)/.test(q)
    || /光滑.{0,30}(?:离开弹簧|分离|原长(?:处|位置)?)(?:之?后|起)(?:为|是|才|开始|地面|水平面|变为)*粗糙/.test(q)
    || /粗糙(?:段|区|面)(?:起点|始于|从|开始于|起始于)(?:是|为|在|位于|弹簧|恢复)*原长/.test(q);
  const whole=/(?:全程|始终|整个|全段|均匀|从释放|从静止释放起).{0,12}(?:粗糙|有摩擦)|(?:粗糙|有摩擦).{0,7}(?:全程|始终)|(?:释放|弹开|恢复原长)前.{0,8}(?:也|已|就)?有摩擦|(?:原长|离开弹簧|分离)后仍(?:然)?(?:有摩擦|粗糙)/.test(q);
  const onRough=/(?:置于|放在|放置在|在|位于|处于|沿)?粗糙(?:的)?水平(?:面|地面|桌面|轨道|导轨|木板)|水平(?:面|地面|桌面|轨道|导轨)(?:是|为|均|都|处处|始终|全程)*粗糙/.test(q);
  const late=/(?:离开弹簧|分离|恢复原长).{0,20}(?:粗糙|有摩擦)/.test(q);
  const smooth=/光滑/.test(q);
  if (/(?:滑行|滑过|运动|原长后|距原长|原长右侧|原长以右|原长前|离开弹簧后|分离后)(?:了|再|经过|继续)?[\d.]+(?:cm|m|厘米|米)|不同摩擦|分段摩擦|另一粗糙|两根弹簧|水平外力|动摩擦(?:因数|系数).{0,9}[\d.](?:和|与|、|及)[\d.]/.test(q))return;
  if (/分界|粗糙(?:段|区|面|路面)的?起点/.test(q)&&!transition)return;
  if (transition && !whole && /粗糙|摩擦/.test(q))return 0;
  if (!transition && !smooth && (whole || onRough && !late))return 1;
}

export function physicsStatementKind(statement) {
  const q = normalized(statement);
  if (springRampIntent(statement) && !/第三次|非弹性|外力作用下|阻尼|撤去|改变条件/.test(q)) return springRampType;
  if (/弹簧/.test(q) && /离开弹簧|与弹簧分离|离开弹簧后|恢复原长|不相连|不连接|不粘连|不黏连|不拴接|脱离弹簧|分离时|过原长后/.test(q) &&
      /粗糙(?:的)?水平|动摩擦因数.{0,16}水平|水平.{0,18}(?:摩擦|粗糙)|水平.{0,36}原长后.{0,3}粗糙/.test(q) &&
      !/离台|落地|平抛|碰撞|斜面|撞墙|反弹|第二|两物块/.test(q)) return "spring_friction_track";
  if (/正方形(?:的)?(?:金属框|线框)|正方形.{0,9}线圈|金属框.{0,8}正方形/.test(q) &&
      /焦耳热|感应电流|安培力/.test(q) && /磁场|磁感应强度/.test(q) &&
      /对角线|下半|半个/.test(q) && !/穿出|移出|转动|脱离磁场/.test(q)) return "faraday_half_loop";
  if (/匀强磁场/.test(q) && /带电粒子|带电小球|带正电|带负电/.test(q) &&
      /纸面|纸内|纸外/.test(q) && /沿x轴正向|沿\+x|沿x正方向|沿x轴正方向/.test(q) &&
      !/碰.{0,3}壁|边界|分区|电场|圆管|两段|同时受|垂直分量/.test(q)) return "magnetic";
}

export function physicsStatementPlan(statement, expectedKind) {
  const q = normalized(statement);
  const type = expectedKind ?? physicsStatementKind(q);
  let parameters;
  if(type===springRampType) {
    // Use the same observed quantities as the photo path. Leave missing values to the model.
    const plan=springRampRequest({},statement);
    if (!plan?.parameters || plan.parameters.attached===undefined ||
        /动摩擦因数(?:为|=)\d|μ=\d|劲度系数(?:为|=)|弹簧原长(?:为|=)/.test(q)) return null;
    const {incoming,common,peakTime,slopeSin}=plan.parameters;
    if (!(incoming>common && incoming<2*common && peakTime>0 && slopeSin>0 && slopeSin<1)) return null;
    const separation=read(q,number+"s时(?:两物块|两者|A与B|A、B)?分离");
    if (separation!==undefined && Math.abs(2*peakTime-separation)>1e-6)return null;
    return {type,parameters:plan.parameters};
  } else if (type === "spring_friction_track") {
    const roughFromStart=springSurface(q);
    const amount=q.match(new RegExp("(?:压缩(?:了|量|至)?|形变)(?:为|=|:)?(?:[xX](?:_?0)?=)?"+number+"(cm|m|厘米|米)(?!/)"));
    if (roughFromStart===undefined || !amount || springConflict(q) || !springAtRest(q))return null;
    const staticFriction=springStaticCoefficient(q);
    parameters = {
      mass: read(q, number+"(?:kg|千克)"),
      stiffness: read(q, number+"(?:N/m|牛顿/米)"),
      compression: Number(amount[1])*(["cm","厘米"].includes(amount[2]) ? .01 : 1),
      friction: read(q, "(?:动摩擦因数|动摩擦系数|μ(?:_?[k动])?)(?:为|=|:|取)?"+number),
      ...(staticFriction!==undefined&&{staticFriction}),
      g: read(q, "(?:\\bg|重力加速度)(?:=|为|取)"+number+"m/s(?:\\^?2)?"),
      roughFromStart,
    };
    if(parameters.mass<=0 || parameters.stiffness<=0 || parameters.compression<0 || parameters.g<=0 ||
      parameters.friction<0 || staticFriction<parameters.friction)return null;
  } else if (type === "magnetic") {
    const inside = /垂直(?:于)?纸面向(?:里|内)|(?:指向|垂直)纸内|垂直纸面向里|指向纸里/.test(q);
    const outside = /垂直(?:于)?纸面向外|(?:指向|垂直)纸外|出纸面/.test(q);
    const chargeSign = /负带电|带负电|负电荷/.test(q) ? -1 : /正带电|带正电|正电荷/.test(q) ? 1 : 0;
    const ratio = read(q,"(?:q/m|比荷)(?:=|为)?"+number+"C/kg");
    const givenMass = read(q,number+"kg(?![/·])");
    const givenCharge = read(q,number+"C(?!/)");
    const angle = read(q,"(?:转过|偏转)"+number+"(?:度|°)");
    const field = read(q,number+"T(?![a-z])");
    if (inside===outside || !chargeSign && !ratio && !givenCharge || field===undefined) return null;
    const mass = givenMass ?? (ratio ? 1 : undefined);
    parameters = {
      mass,
      charge: givenCharge===undefined && ratio ? (chargeSign || Math.sign(ratio))*Math.abs(ratio)*mass
        : givenCharge===undefined ? undefined : (chargeSign || Math.sign(givenCharge))*Math.abs(givenCharge),
      field: Math.abs(field)*(inside?-1:1),
      speed: read(q, number+"m/s(?![\\d^²])"),
      ...(angle!==undefined && {turnAngle:angle}),
    };
  } else if (type==="faraday_half_loop") {
    const field = q.match(new RegExp("B\\(t\\)="+number+"([+-](?:\\d+(?:\\.\\d+)?|\\.\\d+))t","i"));
    const inside = /垂直(?:于)?纸面向(?:里|内)|指向纸内|叉号|打叉/.test(q);
    const outside = /垂直(?:于)?纸面向外|指向纸外|出纸面|圆点|小黑点/.test(q);
    const resistance = q.match(/(?:电阻|电阻率)(?:为|等于|[:=])?(?:[a-zλ]?=)?(\d+(?:\.\d+)?)(?:[×x*]10(?:\^\{?)?([+-]?\d+)\}?)?Ω\/m/i);
    const horizon = read(q,"(?:到|~|至|-)t?=?"+number+"s");
    const focus = read(q,"t="+number+"s时");
    if (!field || !resistance || inside===outside || !/下方|下半/.test(q)) return null;
    if (focus!==undefined && (focus<0||focus>horizon)) return null;
    const sign=inside?-1:1;
    parameters = { edge:read(q,"边长(?:为|l=|=)?"+number+"m"), resistancePerMeter:Number(resistance[1])*10**Number(resistance[2]??0),
      fieldStart:sign*Number(field[1]),fieldRate:sign*Number(field[2]),duration:horizon,
      ...(focus!==undefined&&{observationTime:focus}) };
  } else return null;
  if (!Object.values(parameters).every(Number.isFinite)) return null;
  return {type,parameters};
}
