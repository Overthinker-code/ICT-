// Optional measurements start empty; only finite values in the declared range may be cited.
export function validParameter(defaults, optional, key, value) {
  if (Object.hasOwn(optional, key)) {
    const field = optional[key];
    return field.type === "number" && Number.isFinite(value)
      && (field.min === undefined || value >= field.min)
      && (field.max === undefined || value <= field.max);
  }
  return Object.hasOwn(defaults, key) && typeof defaults[key] === typeof value
    && (typeof value !== "number" || Number.isFinite(value))
    && (typeof value !== "string" || value.length < 100);
}

// This information restores the view, never solver parameters or measurements.
export function labViewSnapshot({view, camera, step}={}) {
  const out={};
  const short=s=>typeof s==="string" && s.length<=80;
  if (Number.isInteger(step) && step>=0 && step<100)out.step=step;
  if (Number.isFinite(view?.time) && view.time>=0 && view.time<=1e8) {
    const track={time:view.time};
    for (const k of ["graph","speed","metric","window"]) if(short(view[k]))track[k]=view[k];
    if(typeof view.overlay==="boolean")track.overlay=view.overlay;
    const f=view.focus;
    if(f?.kind==="event" && short(f.label) && Number.isInteger(f.occurrence) && f.occurrence>=0 && f.occurrence<100)
      track.focus={kind:"event",label:f.label,occurrence:f.occurrence};
    out.view=track;
  }
  if(camera?.kind==="plot" && [camera.x,camera.y,camera.scale].every(Number.isFinite) &&
      camera.scale>=.18 && camera.scale<=40 && Math.max(Math.abs(camera.x),Math.abs(camera.y))<=1e9) {
    out.camera={kind:"plot",x:camera.x,y:camera.y,scale:camera.scale,focus:short(camera.focus)?camera.focus:null};
  }
  if(camera?.kind==="spatial" && [camera.yaw,camera.pitch,camera.zoom].every(Number.isFinite)){
    const {yaw,pitch,zoom,aux,focused,lessonFocus}=camera;
    out.camera={kind:"spatial",yaw,pitch,zoom,aux:aux!==false,focused:short(focused)?focused:null,
      lessonFocus:Array.isArray(lessonFocus)?lessonFocus.slice(0,6).flatMap(a=>
        a?.kind==="measure" && short(a.key)?[{kind:a.kind,key:a.key}]:
        ["edge","face"].includes(a?.kind) && Number.isInteger(a.index) && a.index>=0?[{kind:a.kind,index:a.index}]:[]):[]};
  }
  return out;
}
