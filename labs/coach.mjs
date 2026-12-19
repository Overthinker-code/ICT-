// Both the sandbox and the server reconstruct the question and verdict.
// The only user claims are the previous controls and which option was picked.
import { summarizeSample, displayNumber } from "./statistics.mjs";
import { relativeAmplitude } from "./strings.mjs";
import { levelStatus, sliceGraph } from "./stage-levels.mjs";
import { prediction } from "./prediction.mjs";
import { targetFor, checkTarget } from "./target.mjs";
import { rollingControls, rollingRaceReadings } from "./rolling-race.mjs";
import { balanceReading } from "./balance.mjs";
import { benchLimits } from "./optical-bench.mjs";
import { pivotLimits } from "./pivot.mjs";
import { maxSamples, maxTrials } from "./sampling.mjs";

const f = (x) => String(Number(x.toPrecision(5)));
const finite = (...xs) => xs.every(Number.isFinite);
const close = (a, b) => Math.abs(a - b) <= 1e-10 * Math.max(1, Math.abs(a), Math.abs(b));
const observation = (finding, next) => ({ finding, next });
function matches(scene, s) {
  if (!s || typeof s !== "object" || Array.isArray(s) || !scene?.defaults || !scene.input) return false;
  const d = scene.defaults,
    keys = Object.keys(d);
  if (Object.keys(s).length !== keys.length || !keys.every((k) => Object.hasOwn(s, k) && Number.isFinite(s[k])))
    return false;
  // Before-controls are supplied by the client. Verify even values that a
  // known prediction is about to overwrite, and don't accept a different rig.
  const inRange = (x, lo, hi) => x >= lo && x <= hi;
  const ranges = (spec) => Object.entries(spec).every(([key, [lo, hi]]) => inRange(s[key], lo, hi));
  switch (scene.kind) {
    case "dynamicScene":
      return !!scene.input.levels && scene.input.controls.every(c=>inRange(s[c.key],c.min,c.max));
    case "statistics": {
      const {values} = scene.input;
      return Number.isInteger(s.index) && inRange(s.index,0,values.length-1) &&
        inRange(s.value,-1e6,1e6) && Math.abs(s.value-Math.round(s.value*10000)/10000)<=1e-9 &&
        (s.bins===undefined || (Number.isInteger(s.bins) && inRange(s.bins,1,20)));
    }
    case "strings":
      return scene.input.specified && Number.isInteger(s.harmonic) && [0,1].includes(s.parts) &&
        ranges({span:[10,1000],harmonic:[1,6],probe:[0,100],clock:[0,1]}) &&
        ("waveSpeed" in d ? inRange(s.waveSpeed,1,2000):ranges({tension:[1,200],lineMass:[.5,15]}));
    case "liquid":
      return (
        s.gravity === d.gravity &&
        inRange(s.areaRatio, 0.5, 2) &&
        ("probeLevel" in d ? inRange(s.probeLevel, 0, 42) : inRange(s.probe, 0, 100)) &&
        (scene.input.mode === "oil"
          ? inRange(s.oilDensity, 400, 990) && inRange(s.oilDepth, 0, 24)
          : inRange(s.applied, -1800, 1800))
      );
    case "capillary":
      return ranges({ bore: [0.3, 1.5], reference: [0.3, 1.5], contact: [0, 180] });
    case "freeSurface":
      return (
        s.gravity === d.gravity &&
        [0, 1].includes(s.slosh) &&
        ranges({
          tankWidth: [6, 300],
          tankHeight: [6, 240],
          tankAccel: [-30, 30],
          liquidFill: [10, 90],
          progress: [0, 100],
        })
      );
    case "slice":
      return (
        ranges({ position: [-15, 115], tilt: [0, 90], azimuth: [-180, 180] }) &&
        [0, 1, 2].includes(s.stage) &&
        ("side" in d ? ["side"] : ["length", "width", "height"]).every((k) =>
          inRange(s[k], Math.min(0.05, d[k]), Math.max(10, d[k] * 3)),
        )
      );
    case "pivot":
      return ranges(pivotLimits) && s.gravity === d.gravity && s.mass === d.mass && inRange(s.progress, 0, 100);
    case "opticalBench":
      return ranges(benchLimits(d));
    case "balance":
      return (
        s.beamLength === d.beamLength &&
        s.gravity === d.gravity &&
        inRange(s.deskWidth, 0.15 * d.beamLength, 1.5 * d.beamLength) &&
        Math.abs(s.offset) <= 1.4 * d.beamLength &&
        !!balanceReading(s)
      );
    case "rollingRace":
      return (
        inRange(s.raceProgress, 0, 100) &&
        Object.entries(rollingControls).every(([k, [, lo, hi]]) => inRange(s[k], lo, hi))
      );
    case "sampling":
      return (
        Object.values(s).every(Number.isInteger) &&
        [0, 1, 2].includes(s.population) &&
        ranges({ sampleSize: [1, maxSamples], trials: [1, maxTrials], seed: [0, 2147483647] })
      );
    default:
      return false;
  }
}

// Describe only this configuration. Never infer a prediction or a learner's
// intent from the final position of a slider, or trust text from the iframe.
export function explainState(scene, s, m) {
  if (!m || !matches(scene, s)) return null;
  switch (scene.kind) {
    case "dynamicScene": {
      const {levels}=scene.input;
      const {count}=sliceGraph(levels,s.height,s.abscissa);
      if(m.count!==count)return null;
      return observation(levelStatus(levels,{vars:s}),"把横线贴近一个端点，比较它与上下相邻位置的解数。");
    }
    case "strings": {
      const a=relativeAmplitude(s,scene.input);
      if(a===null || (m.relative!=null&&!close(a,m.relative)))return null;
      const reason=a<1e-7?"是波节，整周期保持静止。":a>.99999?"是波腹，振幅最大。":"的振幅是 "+f(a)+" A。";
      return observation("距左端 "+f(s.span*s.probe/1e4)+" m 处"+reason,"慢放一个周期，再保持探针位置切换振型，对照振幅。");
    }
    case "statistics": {
      const {values,unit=""}=scene.input;
      const {mean,median}=summarizeSample(values.with(s.index,s.value));
      if(!close(m.mean,mean)||!close(m.median,median))return null;
      return observation("第 "+(s.index+1)+" 项为 "+displayNumber(s.value)+unit+"，平均数 "+displayNumber(mean)+unit+"，中位数 "+displayNumber(median)+unit+"。",
        "先看蓝圈标出的居中位置，再只移动一项，比较中位数与平均数。");
    }
    case "liquid": {
      if (!finite(m.delta, m.pLeft, m.pRight)) return null;
      if (scene.input.mode !== "oil") {
        const difference = close(m.delta, 0)
          ? "水面一样高"
          : (m.delta > 0 ? "右" : "左") + "侧高 " + f(Math.abs(m.delta)) + " cm";
        return observation(
          "左端表压 " + f(s.applied) + " Pa，" + difference + "。压差决定高度差，管径只影响两边各移动多少。",
          !s.applied ? "把左端表压调到 490 Pa，再比较左右水面。" : "把表压改成相反数，比较两侧水面和探针读数。",
        );
      }
      if (!finite(m.freeGap)) return null;
      if (!s.oilDepth)
        return observation(
          "油层厚度为零，两侧水面齐平。",
          "在左管加 10 cm 油，分开量水位差和最上面两液面的高度差。",
        );
      if (m.pressureGap > 1e-7)
        return observation(
          "两探针相差 " + f(m.pressureGap) + " Pa。左探针已高于油水界面，两点不再都在水中。",
          "点「移到界面」，看压差何时归零。",
        );
      if (s.probeLevel != null && m.pLeft === 0 && m.pRight === 0)
        return observation(
          "两个探针都在液面处或液面外，表压同为零。",
          "点「移到界面」，再往下拖探针，看两侧压强怎样变化。",
        );
      return observation(
        "油层 " +
          f(s.oilDepth) +
          " cm 分成了水位差 " +
          f(m.delta) +
          " cm 和上方液面差 " +
          f(m.freeGap) +
          " cm。油越密，前者越大，后者越小。",
        s.probeLevel != null
          ? "保持油层厚度，只调油的密度，检查两段高度之和。"
          : "保持密度不动，把油层变薄，比较两段高度变化的比例。",
      );
    }
    case "capillary": {
      if (!finite(m.rise, m.referenceRise)) return null;
      if (s.contact === 90)
        return observation(
          "接触角为 90°，表面张力没有竖直分量，两根管子的平均液面都与槽面齐平。",
          "把接触角调到 90° 两侧，分别比较哪根管的升降幅度更大。",
        );
      return observation(
        "实验管液面比槽面" +
          (m.rise > 0 ? "高 " : "低 ") +
          f(Math.abs(m.rise)) +
          " mm。接触角不变时，内径越小，升降幅度越大。",
        s.bore === s.reference
          ? "让 A 管内径和 B 管不同，再比较液面。"
          : "把接触角调到 90°，看两根管子的液面能否齐平。",
      );
    }
    case "freeSurface": {
      if (!finite(m.overflow, m.leftDepth, m.rightDepth, m.spillAt)) return null;
      const d = m.leftDepth - m.rightDepth,
        depth = close(d, 0) ? "两端等深" : (d > 0 ? "左" : "右") + "端多 " + f(Math.abs(d)) + " cm";
      if (s.slosh && finite(m.elapsed))
        return observation(
          "当前" + depth + "。水面还在晃动，不能直接用稳定斜率推算加速度。",
          "暂停后切回静态，比较此刻和稳定后的两端水深。",
        );
      if (m.overflow > 0)
        return observation(
          "这次有 " + f(m.overflow) + "% 的水溢出，剩余水量已经改变。",
          "把加速度大小降到 " + f(m.spillAt) + " m/s² 附近，找刚好不溢出的分界。",
        );
      if (!s.tankAccel)
        return observation(
          "加速度为零，稳定后两端水深都为 " + f(m.leftDepth) + " cm。",
          "给小车一个向右的加速度，观察哪面水先升高。",
        );
      return observation(
        depth +
          "。" +
          (Math.min(m.leftDepth, m.rightDepth) === 0
            ? "一端已露底，液面只跨过部分槽宽。"
            : "加速度指向浅的一端，稳定斜率大小是 |a|/g。"),
        "把加速度改成相反数，比较水面高度差的大小和方向。",
      );
    }
    case "slice": {
      if (!finite(m.vertices, m.area)) return null;
      if (m.vertices < 3 || m.area <= 0)
        return observation(
          "现在没有截出多边形。截平面可能只碰到棱、顶点，或已移出盒体。",
          "保持角度不变，把截面往 50% 移，观察顶点在哪些棱上出现。",
        );
      const unit = scene.input.unit ? scene.input.unit + "²" : "平方单位";
      const mirrored = 100 - s.position;
      return observation(
        "截面有 " +
          f(m.vertices) +
          " 个顶点，面积 " +
          f(m.area) +
          " " +
          unit +
          "。" +
          (close(s.position, 50) ? "现在经过盒体中心。" : "与另一侧的对称截面全等。"),
        close(s.position, 50)
          ? "保持角度不变，分别移到 30% 和 70%，比较两个面积。"
          : "保持角度不变，移到对称位置 " + f(mirrored) + "%，核对面积和顶点数。",
      );
    }
    case "pivot": {
      if (!finite(m.speed, m.tension, m.height)) return null;
      const r = s.length * (1 - s.pegRatio / 100),
        h = s.length * (1 - Math.cos((s.releaseAngle * Math.PI) / 180));
      if (!(r > 0)) return null;
      const ratio = h / r;
      const outcome =
        ratio <= 1 + 1e-12
          ? "摆球会沿圆弧折返"
          : ratio >= 2.5 - 1e-12
            ? "摆球能绕钉一周"
            : "绳子会在上升途中松弛";
      if (!finite(m.radius) && m.tension === 0)
        return observation(
          "绳已松弛，球速 " + f(m.speed) + " m/s。接下来只有重力改变速度。",
          "往回拖到绳子刚松的时刻，核对拉力是否为零。",
        );
      return observation(
        "释放高度是短半径的 " + f(ratio) + " 倍，" + outcome + "。绕一圈至少需要 2.5 倍。",
        ratio >= 2.5
          ? "减小钉距占比，让短半径变大，再看最高点拉力。"
          : "增大释放角或钉距占比，让比值接近 2.5，再看拉力。",
      );
    }
    case "opticalBench": {
      if ("focal2" in s) {
        if (!finite(m.afocalGap)) return null;
        if (!finite(m.imageDistance))
          return close(s.gap, m.afocalGap)
            ? observation(
                "两镜间距等于焦距之和 " + f(m.afocalGap) + " cm，出射光平行，像在无穷远。",
                "稍微增减镜距，比较两边的出射方向。",
              )
            : null;
        return observation(
          m.imageDistance === 0
            ? "第一片的焦点恰在第二片镜面，光束在镜面相交后发散。"
            : m.imageDistance < 0
              ? "出射光发散，反向延长线在第二片左侧 " + f(-m.imageDistance) + " cm 相交。"
              : "出射光会聚，在第二片右侧 " + f(m.imageDistance) + " cm 相交。",
          "调镜距到 " + f(m.afocalGap) + " cm，看看出射光能否变平行。",
        );
      }
      if (!finite(m.transmission)) return null;
      if (s.blocked >= 100)
        return observation("挡板已覆盖整个孔径，没有光通过，屏上无像。", "退回到遮挡一半，看像的范围和亮度。");
      if (!finite(m.imageDistance))
        return observation(
          "物体在焦面上，透过镜片的光平行出射，有限远处没有清晰的像。",
          "把物距调大，再去比较遮挡前后的亮度。",
        );
      return observation(
        "孔径还透过 " +
          f(m.transmission) +
          "% 的光。" +
          (m.imageDistance < 0
            ? "物距小于焦距，虚像不能投到屏上。"
            : "像仍完整，遮掉一部分孔径改变亮度，不改变像距。"),
        m.imageDistance < 0
          ? "先把物距调到两倍焦距，再把遮挡高度调到 50%。"
          : "只移动挡板，核对像距和通光比例是否一起改变。",
      );
    }
    case "balance": {
      if (!finite(m.margin)) return null;
      const r = balanceReading(s);
      if (!r) return null;
      if (r.state === "free")
        return observation("尺子已经离开桌面，没有桌面的支持力。", "把尺子拖回桌面，让合重心落在接触区内。");
      return observation(
        r.margin === 0
          ? "合重心恰在桌沿，重力对该边缘的力矩为零。"
          : "合重心在桌沿" +
              (m.margin > 0 ? "内" : "外") +
              " " +
              f(Math.abs(m.margin)) +
              " cm，" +
              (m.margin > 0 ? "桌面能在它正下方提供支持。" : "重力使尺子向外翻转。"),
        r.margin === 0
          ? "再向外移动一点，看力矩符号怎样变化。"
          : "把中心偏移调到 " + f(r.dir > 0 ? r.rightLimit : r.leftLimit) + " cm 附近，找临界位置。",
      );
    }
    case "rollingRace": {
      if (!finite(m.minFriction)) return null;
      const r = rollingRaceReadings(s, scene.input);
      if (r.blocked)
        return observation(
          "至少需要 " + f(m.minFriction) + " 的静摩擦系数才能全程纯滚动。给定条件不足，不能用纯滚动公式排名。",
          "减小坡角，观察何时能恢复纯滚动。",
        );
      if (!finite(m.arrivalGap, m.raceTime)) return null;
      if (r.smooth)
        return observation(
          "光滑斜面上没有摩擦力矩。物体从静止下滑，触线时刻相同。",
          "切换到纯滚动情形，比较触线时间差。",
        );
      return observation(
        "最早和最晚触线相差 " + f(m.arrivalGap) + " s。纯滚动时，转动惯量与 mR² 的比值越小，加速度越大。",
        "只改半径，检查到达时间差和累计圈数各自怎样变化。",
      );
    }
    case "sampling": {
      if (!finite(m.standardError, m.empiricalMean)) return null;
      return observation(
        "每组 " +
          s.sampleSize +
          " 个，均值的理论标准差是 " +
          f(m.standardError) +
          "。重复组数影响直方图的波动，不改变这个理论值。",
        s.sampleSize <= 25
          ? "保持组数不变，把每组样本量增到 " + 4 * s.sampleSize + "，检查理论标准差是否减半。"
          : "把每组样本量先设为 25，再设为 100，比较理论标准差。",
      );
    }
    default:
      return null;
  }
}

// Review the same variable that was predicted before moving to a new goal.
function review(scene, before, state) {
  switch (scene.kind) {
    case "liquid":
      return scene.input.mode === "oil" && before.oilDepth > 0
        ? "把油的密度调回 " + f(before.oilDensity) + " kg/m³，读「油面 − 右水面」，再和水位差比较。"
        : state.next;
    case "strings":
      return "保留探针，切回第 "+before.harmonic+" 振型。比较两个振型在这点的最大位移，别只看某一帧。";
    case "statistics":
      return "把第 "+(before.index+1)+" 项还原为 "+displayNumber(before.value)+(scene.input.unit??"")+"。对比两次排序的中间位置。";
    case "sampling":
      return "把每组样本量调回 " + before.sampleSize + "，只改重复组数，看看理论标准差变不变。";
    case "pivot":
      return "依次点「碰钉前」和「碰钉后」，先比较速率，再看半径和拉力。";
    case "slice":
      return "把位置移回 " + f(before.position) + "%，比较正视图里的截面积。顶点数相同也可能有不同面积。";
    case "capillary":
      return "把 A 管内径调回 " + f(before.bore) + " mm，比较带正负号的液面高度。";
    case "rollingRace":
      return "回到起点，再点「首个触线」，观察同一时刻各物体的位移。";
    case "opticalBench":
      return "focal2" in before
        ? "把镜距调回 " + f(before.gap) + " cm，比较第二片后光线的方向。"
        : "把挡板调回 " + f(before.blocked) + "%，核对圆孔的透光面积。";
    default:
      return state.next;
  }
}

export function explainTrial(scene, values, measurements, trial) {
  if (
    !trial ||
    !matches(scene, trial.before) ||
    !matches(scene, values) ||
    !measurements ||
    scene.input?.smooth
  )
    return null;
  const { kind, before, choice } = trial;
  try {
    const state = explainState(scene, values, measurements);
    if (!state) return null;
    if (kind === "prediction") {
      if (
        !Number.isInteger(choice) ||
        Object.keys(trial).some((k) => !["kind", "before", "choice"].includes(k))
      )
        return null;
      const q = prediction(scene, before);
      if (!q || choice < 0 || choice >= q.options.length) return null;
      const expected = { ...before, ...q.patch };
      if (Object.keys(expected).some((k) => !close(expected[k], values[k]))) return null;
      const right = choice === q.answer;
      return {
        kind,
        goal: q.prompt,
        selected: q.options[choice],
        verdict: right ? "correct" : "incorrect",
        finding: (right ? "" : "实际是「" + q.options[q.answer] + "」。") + q.result,
        next: right ? state.next : review(scene, before, state),
      };
    }
    if (kind === "target") {
      if (Object.keys(trial).some((k) => !["kind", "before"].includes(k))) return null;
      const task = targetFor(scene, before);
      if (!task) return null;
      const { reached, text, hint } = checkTarget(task, values, measurements);
      return {
        kind,
        goal: task.title,
        verdict: reached ? "reached" : "trying",
        finding: text,
        next: reached ? state.next : hint,
      };
    }
  } catch {
    return null;
  }
  return null;
}
