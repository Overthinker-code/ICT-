export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const tau = 2 * Math.PI;

export function binarySearch(items, target, { mode="any", base=0, english=false }={}) {
  let low=0, high=items.length-1, best;
  const steps=[{low,high,text:english?"Start with the entire sorted array.":"搜索范围是整个有序数组。"}];
  while (low<=high) {
    const mid=Math.floor((low+high)/2), value=items[mid], equal=value===target;
    const step={low,high,mid};
    if (equal) {
      best=mid;
      if (mode==="any") {
        steps.push({...step,found:true,text:english?"Found "+value+" at index "+(mid+base)+".":"在下标 "+(mid+base)+" 找到 "+value+"。"});
        return steps;
      }
    }
    const right=value<target || (equal && mode==="last");
    const direction=english?(right?"right":"left"):(right?"右":"左");
    step.text=equal
      ? english?"Save index "+(best+base)+" and check the "+direction+" half for another match."
        :"先记下下标 "+(best+base)+"，再检查"+direction+"侧有没有相同的值。"
      : value+(right?" < ":" > ")+target+(english?". Search the "+direction+" half.":right?"，排除中点及其左侧。":"，排除中点及其右侧。");
    if (right) low=mid+1;
    else high=mid-1;
    steps.push({...step,best});
  }
  if (best!==undefined) {
    const which=mode==="first"?(english?"first":"第一次"):(english?"last":"最后一次");
    steps.push({low,high,found:true,best,text:english?"The "+which+" match is at index "+(best+base)+"."
      :"剩余区间已空，"+which+"出现的下标为 "+(best+base)+"。"});
  } else steps.push({low,high,text:english?"No candidates left. "+target+" is not in this array.":"候选区间为空，数组中没有 "+target+"。"});
  return steps;
}

export function binaryReading(steps,i) {
  if(!Number.isInteger(i)||!steps[i])throw RangeError("二分查找步骤越界。");
  const {mid,found}=steps[i], next=steps[i+1]??steps[i];
  return {comparisons:i-Number(i>0&&mid===undefined),candidates:found?1:Math.max(0,next.high-next.low+1)};
}

export function beatReading({f1,f2}) {
  const frequency=Math.abs(f1-f2);
  return {frequency,interval:frequency?1/frequency:null};
}

export function attention(scores, values, temperature) {
  const maximum = Math.max(...scores);
  const weights = scores.map(score => Math.exp((score - maximum) / temperature));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const normalized = weights.map(weight => weight / total);
  const output = values[0].map((_, column) => normalized.reduce((sum, weight, i) => sum + weight * values[i][column], 0));
  return { weights: normalized, output };
}

function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function montyRound(doors, chosen, rng, openedCount=doors-2) {
  if (!Number.isInteger(openedCount)||openedCount<1||openedCount>doors-2)
    throw new RangeError("主持人至少要开一扇门，同时留下可换的门。");
  const prize=Math.floor(rng()*doors);
  const candidates=Array.from({length:doors},(_,i)=>i).filter(i=>i!==prize&&i!==chosen);
  if (openedCount===doors-2) {
    const alternate=chosen===prize ? candidates.splice(Math.floor(rng()*candidates.length),1)[0] : prize;
    return {prize,alternate,opened:candidates};
  }
  const opened=[];
  while (opened.length<openedCount) opened.push(candidates.splice(Math.floor(rng()*candidates.length),1)[0]);
  if (prize!==chosen) candidates.push(prize);
  const alternate=candidates[Math.floor(rng()*candidates.length)];
  return {prize,alternate,opened};
}

export function montySimulation(doors, chosen, times, seed, openedCount=doors-2) {
  const rng=random(seed);
  let stay=0,switched=0;
  for (let index=0;index<times;index++) {
    const {prize,alternate}=montyRound(doors,chosen,rng,openedCount);
    stay+=Number(prize===chosen);
    switched+=Number(prize===alternate);
  }
  return {stay,switched};
}

export function moonPosition(phase, spin) {
  const angle = phase / 360 * tau;
  const mark = Math.PI + angle * spin;
  return { angle, mark, facing: Math.cos(mark - angle - Math.PI) };
}

export function seaBreeze(hour, amplitude, observations) {
  if (observations) {
    const { land, sea } = hour >= 6 && hour < 18 ? observations.day : observations.night;
    return { land, sea, difference: land - sea };
  }
  // Delayed daily temperature peaks. Values are illustrative, not forecasts.
  const oscillation = Math.cos((hour - 14) / 24 * tau);
  const land = 23 + amplitude * oscillation;
  const sea = 23 + amplitude * .3 * Math.cos((hour - 16) / 24 * tau);
  return { land, sea, difference: land - sea, daylight: hour >= 6 && hour < 18 };
}

export function beat(f1, f2, t) {
  return Math.sin(tau * f1 * t) + Math.sin(tau * f2 * t);
}

export function period(length, gravity = 9.81) {
  return tau * Math.sqrt(length / gravity);
}

export function braking({ time, deceleration, initialSpeed=8 }) {
  const t=Math.min(time,initialSpeed/deceleration);
  const distance=initialSpeed*t-.5*deceleration*t*t;
  return { distance, busSpeed:Math.max(0,initialSpeed-deceleration*time), offset:initialSpeed*time-distance };
}

export function diceSupport(sides, face, event = "both", condition = "either") {
  const pairs = [];
  for (let a = 1; a <= sides; a++) for (let b = 1; b <= sides; b++) {
    if (condition==="first" ? a!==face : condition==="second" ? b!==face : a!==face && b!==face) continue;
    const match = event === "first" ? a === face : event === "second" ? b === face : a === face && b === face;
    pairs.push({ a, b, match });
  }
  return { pairs, good: pairs.filter(pair => pair.match).length };
}

export function factorialTrace(n) {
  const stack = [];
  const trace = [{ phase: "ready", stack: [], returned: null }];
  for (let value = n; value >= 0; value--) {
    stack.unshift(value);
    trace.push({ phase: "call", stack: [...stack], returned: null });
  }
  let result = 1;
  trace.push({ phase: "base", stack: [...stack], returned: result });
  while (stack.length) {
    const popped = stack.shift();
    result *= Math.max(1, popped);
    trace.push({ phase: "return", stack: [...stack], returned: result, popped });
  }
  return trace;
}

export function fibonacciTrace(n) {
  const stack = [];
  const visits = {};
  const trace = [{ phase: "ready", stack: [], returned: null, visits: {} }];
  function record(phase, returned = null, popped) {
    trace.push({ phase, stack: [...stack].reverse(), returned, popped, visits: { ...visits } });
  }
  function visit(value) {
    stack.push(value);
    visits[value] = (visits[value] ?? 0) + 1;
    record("call");
    const result = value < 2 ? value : visit(value - 1) + visit(value - 2);
    if (value < 2) record("base", result);
    stack.pop();
    record("return", result, value);
    return result;
  }
  visit(n);
  return trace;
}

export const signalPhases = [
  { key: "green", label: "绿灯", action: "通行", duration: 5 },
  { key: "amber", label: "黄灯", action: "即将切换到红灯", duration: 2 },
  { key: "red", label: "红灯", action: "停止", duration: 5 },
];
export const signalDuration = signalPhases.reduce((total, phase) => total + phase.duration, 0);

export function signalAt(time) {
  const elapsed = (time % signalDuration + signalDuration) % signalDuration;
  let start = 0;
  for (const [index, phase] of signalPhases.entries()) {
    const end = start + phase.duration;
    if (elapsed < end)
      return { ...phase, index, start, end, remaining: end - elapsed };
    start = end;
  }
}

export function market(demandShift, costShift) {
  const quantity = (12 + demandShift - costShift) / 2;
  return { quantity, price: quantity + 2 + costShift };
}

export function marketCeiling(cap, supplySlope, demandIntercept, demandSlope, supplyIntercept = 0) {
  const equilibrium=(demandIntercept-supplyIntercept)/(supplySlope+demandSlope);
  const price=Math.min(cap,equilibrium), supply=Math.max(0,supplySlope*price+supplyIntercept);
  // At the shared intersection use one value, never a microscopic shortage from rounding.
  const demand=price===equilibrium?supply:Math.max(0,demandIntercept-demandSlope*price);
  return {equilibrium,price,supply,demand,shortage:Math.max(0,demand-supply)};
}

// Equal-amplitude sources in wavelength units. Phase refers to the right source.
export function waveProbe({ probeX, probeY, spacing, phase, ampLeft=1, ampRight=1 }) {
  const left = Math.hypot(probeX + spacing / 2, probeY);
  const right = Math.hypot(probeX - spacing / 2, probeY);
  const path = right - left;
  const degrees = ((phase - 360 * path) % 360 + 360) % 360;
  const localPhase = Math.abs(degrees - 360) < 1e-8 ? 0 : degrees;
  const angle=localPhase*Math.PI/180;
  const amplitude = Math.hypot(ampLeft+ampRight*Math.cos(angle),ampRight*Math.sin(angle));
  return { path, localPhase, amplitude: amplitude < 1e-10 ? 0 : amplitude };
}

// A uniform spherical shell avoids the plane-parallel approximation's pole at sunset.
export function transmission({ altitude, density }) {
  const radius = 6371, height = 8;
  const vertical = radius * Math.sin(altitude * Math.PI / 180);
  const air = (Math.sqrt(vertical ** 2 + 2 * radius * height + height ** 2) - vertical) / height;
  const direct = wavelength => 100 * Math.exp(-.10 * density * air * (550 / wavelength) ** 4);
  return { air, blue: direct(450), red: direct(650) };
}
