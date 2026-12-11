const number = "([+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+))";
const read = (text, expression) => {
  const value = text.match(new RegExp(expression, "i"))?.[1];
  return value === undefined ? undefined : Number(value);
};

function normalized(text) {
  return String(text ?? "").normalize("NFKC").replaceAll("−","-")
    .replace(/\\(?:mathrm|text)\{([^{}]+)\}/g,"$1").replace(/[\s$]/g,"");
}

export function physicsStatementKind(statement) {
  const q = normalized(statement);
  if (/弹簧/.test(q) && /离开弹簧|与弹簧分离|离开弹簧后|恢复原长后/.test(q) &&
      /粗糙(?:的)?水平|动摩擦因数.{0,16}水平|水平.{0,18}(?:摩擦|粗糙)/.test(q) &&
      !/离台|落地|平抛|碰撞|斜面|墙|第二/.test(q)) return "spring_friction_track";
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
  if (type === "spring_friction_track") {
    parameters = {
      mass: read(q, number+"kg"),
      stiffness: read(q, number+"N/m"),
      compression: read(q, "(?:压缩(?:了|量为|量=)?|形变(?:为|=))"+number+"m(?!/)"),
      friction: read(q, "(?:动摩擦因数|μ)(?:为|=)?"+number),
      g: read(q, "\\bg="+number+"m/s(?:\\^?2)?"),
    };
    if (!/静止|由静止|初速度(?:为|=)0/.test(q)) return null;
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
    const sign=inside?-1:1;
    parameters = { edge:read(q,"边长(?:为|l=|=)?"+number+"m"), resistancePerMeter:Number(resistance[1])*10**Number(resistance[2]??0),
      fieldStart:sign*Number(field[1]),fieldRate:sign*Number(field[2]),duration:horizon,
      ...(focus!==undefined&&{observationTime:focus}) };
  } else return null;
  if (!Object.values(parameters).every(Number.isFinite)) return null;
  return {type,parameters};
}
