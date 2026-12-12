// A measurement can arrive between two animation frames. Recompute derived
// values from one parameter snapshot using the same functions as the canvas.
import { bounceAt } from "../labs/bounces.mjs";
import { circuitReadings } from "../labs/lamps.mjs";
import { crossing } from "../labs/river.mjs";
import { parcelAt } from "../labs/journey.mjs";
import { tideLevel } from "../labs/tides.mjs";
import { sales } from "../labs/pricing.mjs";
import { ions } from "../labs/neutralization.mjs";
import { stringModes } from "../labs/strings.mjs";
import { machineReading } from "../labs/machines.mjs";
import { seasonReading } from "../labs/seasons.mjs";
import { transition,spectralNumber } from "../labs/hydrogen.mjs";
import { eclipseReading } from "../labs/eclipses.mjs";

const solvers={
  lamps:circuitReadings,strings:stringModes,bounces:bounceAt,river:crossing,pricing:sales,
  machines:(s,input)=>machineReading(input,s),
  journey:(s,input)=>input.profile?parcelAt(s):{},
  neutralization:(s,input)=>ions(s.addedVolume,input.acid),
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
  return Object.fromEntries(Object.keys(lab.quantities).filter(key=>Number.isFinite(result[key])).map(key=>[key,Math.abs(result[key])<1e-12?0:Number(result[key].toPrecision(12))]));
}
