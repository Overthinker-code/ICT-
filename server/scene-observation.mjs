import { heapTrace } from "../labs/heap-model.mjs";
import { mergeTrace } from "../labs/merge-model.mjs";
import { triangleReadings } from "../labs/triangle-pair.mjs";
import { fourierReadings } from "../labs/fourier-square.mjs";
// A measurement can arrive between two animation frames. Recompute derived
// values from one parameter snapshot using the same functions as the canvas.
import { balanceReading } from "../labs/balance.mjs";
import { capillaryReadings } from "../labs/capillary.mjs";
import { unetReadings } from "../labs/unet.mjs";
import { surfaceTrial } from "../labs/free-surface.mjs";
import { columnReadings } from "../labs/liquid.mjs";
import { opticalBenchReadings } from "../labs/optical-bench.mjs";
import { curveAreaReadings } from "../labs/curve-area.mjs";
import { rollingRaceReadings } from "../labs/rolling-race.mjs";
import { sliceReadings } from "../labs/slice.mjs";
import { pivotModel } from "../labs/pivot.mjs";
import { accumulationAt } from "../labs/accumulation.mjs";
import { soundReading } from "../labs/sound.mjs";
import { createSamplingRun } from "../labs/sampling.mjs";
import { solarRoofModel } from "../labs/solar-roof.mjs";
import { binaryFrame } from "../labs/binary-star.mjs";
import { telescopeModel } from "../labs/telescope.mjs";
import { linkageSolver } from "../labs/linkage.mjs";
import { windowReadings } from "../labs/window.mjs";
import { expansionAt } from "../labs/expansion.mjs";
import { driveReading } from "../labs/drive.mjs";
import { dopplerAt } from "../labs/doppler.mjs";
import { frameValues } from "../labs/reference-frames.mjs";
import { fluidState } from "../labs/fluids.mjs";
import { projectionReadings } from "../labs/projection.mjs";
import { bounceAt } from "../labs/bounces.mjs";
import { circuitReadings } from "../labs/lamps.mjs";
import { crossing } from "../labs/river.mjs";
import { parcelAt } from "../labs/journey.mjs";
import { tideLevel } from "../labs/tides.mjs";
import { sales } from "../labs/pricing.mjs";
import { ions } from "../labs/neutralization.mjs";
import { statisticsReadings } from "../labs/statistics.mjs";
import { stringModes } from "../labs/strings.mjs";
import { machineReading } from "../labs/machines.mjs";
import { seasonReading } from "../labs/seasons.mjs";
import { transition,spectralNumber } from "../labs/hydrogen.mjs";
import { eclipseReading } from "../labs/eclipses.mjs";

import { sequenceReading } from "../labs/progression.mjs";
import { routeReading } from "../labs/route-motion.mjs";
import { cartReadings } from "../labs/cart-pendulum.mjs";
import { discreteModel } from "../labs/discrete-model.mjs";
import { affineModel } from "../labs/affine-model.mjs";
import { traceModel } from "../labs/trace-model.mjs";
import { stageCompiler, stageReadings } from "../labs/stage-model.mjs";
import { binarySearch, binaryReading, beatReading, marketCeiling } from "../labs/models.mjs";
const solvers={
  ceiling:(s,i)=>marketCeiling(s.cap,i.supply,i.intercept,i.demand,i.offset),
  discreteScene:(s,input)=>discreteModel(input.source).frame(s).read,
  affineScene:(s,input)=>affineModel(input.source).frame(s).read,
  binary:(s,input)=>binaryReading(binarySearch(input.items,s.target,input),s.step),
  beat:s=>beatReading(s),
  heapSort:(s,input)=>heapTrace(input).frames[s.step].read,
  mergeSort:(s,input)=>mergeTrace(input).frames[s.step].read,
  traceScene:(s,input)=>traceModel(input.source).frame(s).read,
  dynamicScene:(s,input)=>stageReadings(input,stageCompiler(input).frame(s).measurements),
  progression:sequenceReading,
  routeMotion:routeReading,
  trianglePair:triangleReadings,fourierSquare:fourierReadings,
  cartPendulum:cartReadings,
  unet:unetReadings,capillary:capillaryReadings,balance:balanceReading, freeSurface:s=>surfaceTrial(s).readings,
  curveArea:curveAreaReadings,rollingRace:rollingRaceReadings, liquid:columnReadings,opticalBench:opticalBenchReadings,
  pivot:s=>pivotModel(s).frame(s.progress), slice:sliceReadings,
  accumulation:accumulationAt,sound:soundReading,windowLab:windowReadings,expansion:expansionAt,
  sampling:(s,input)=>createSamplingRun(input.probability)(s),
  solarRoof:s=>solarRoofModel(s).readings,
  telescope:s=>telescopeModel(s).readings,
  binaryStar:s=>binaryFrame(s),
  linkage:(s,input)=>linkageSolver(input,s)?.at(s.angle).readings,
  drive:(s,input)=>driveReading(input,s),doppler:dopplerAt,
  referenceFrames:(s,input)=>frameValues(input,s),
  fluids:(s,input)=>fluidState(input,s),
  projection:(s,input)=>projectionReadings(input.mode,s),
  statistics: statisticsReadings,
  lamps:circuitReadings,strings:stringModes,bounces:bounceAt,river:crossing,pricing:sales,
  machines:(s,input)=>machineReading(input,s),
  journey:(s,input)=>input.profile?parcelAt(s):{},
  neutralization:(s,input)=>ions(s.addedVolume,input.acid,input),
  condensation:s=>({margin:s.surfaceTemp-s.dewPoint}),
  tides:s=>({level:tideLevel(s.progress*Math.PI/50,s.sunPhase,s.solarTide),hours:s.progress/100*(24+50/60)}),
  seasons:s=>{
    const {daylight,noon,declination}=seasonReading(s);
    return {daylight:daylight===null?null:+daylight.toFixed(2),noon:+noon.toFixed(2),declination:+declination.toFixed(2)};
  },
  eclipses:s=>{
    const {latitude,offset,illuminated}=eclipseReading(s);
    return {latitude:+latitude.toFixed(3),separation:Math.round(offset),illuminated:+illuminated.toFixed(1)};
  },
  hydrogen:s=>{
    const r=transition(s);
    return r?.delta?{photon:spectralNumber(r.photon),frequency:spectralNumber(r.frequency),wavelength:spectralNumber(r.wavelength)}:{};
  }
};
export function deriveObservation(lab,values){
  if(!lab || !Object.hasOwn(solvers,lab.kind))return null;
  const s={...lab.defaults,...values};
  if(Object.values(s).some(n=>!Number.isFinite(n)))return null;
  const result=solvers[lab.kind](s,lab.input);
  if(!result)return null;
  // Neither a tiny discriminant nor a trace amount of solute is zero.
  // Preserve those values on replay, including the amount withdrawn.
  const precision=(key,n)=>lab.input?.source?.kind==="mixture" || (lab.input?.intersections && key==="delta")
    ? n : Math.abs(n)<1e-12?0:Number(n.toPrecision(12));
  return Object.fromEntries(Object.keys(lab.quantities).filter(key=>Number.isFinite(result[key])).map(key=>[key,precision(key,result[key])]));
}
