const byId = (id) => document.getElementById(id);
const { scene, def } = boot;
const p = { ...scene.parameters };
const canvas = byId("solid"),
  ctx = canvas.getContext("2d");
const parallel = scene.type === "pyramid_parallel",
  cut = scene.type === "solid_section",
  heightModel = scene.type === "rectangular_pyramid",
  projectionModel = scene.type === "solid_projection";
const sphereModel = scene.type === "right_pyramid_sphere";
const sliceUI = cut && sectionTools(vec, boxSection);
const cutDescription = "拖切面平移，拖交点沿棱移动，拖蓝点转法向，拖空白或方向键旋转。按住 Shift 后用左右键平移截面，Home 恢复视角。";
const boxSize = () => [p.width, p.depth, p.height];
const planeVector = () => [p.nx, p.ny, p.nz];
const normalizedPlane = () => {
  const vector=planeVector(), size=Math.max(...vector.map(Math.abs));
  return vec.unit(vector.map(x=>x/size));
};
const planeRule = document.createElement("span");
if(cut){
  planeRule.id="plane-equation";
  byId("kind").after(planeRule);
}
function equation() {
  const fmt=x=>String(Number(x.toPrecision(5)));
  const n=planeVector();
  const terms=[];
  for(const [i,x] of n.entries()){
    if(!x)continue;
    const sign=x<0?"−":terms.length?"+":"";
    const coefficient=Math.abs(x)===1?"":fmt(Math.abs(x));
    terms.push(sign+coefficient+["x","y","z"][i]);
  }
  const rounded=[...n,p.offset].some(x=>Number(fmt(x))!==x);
  return terms.join(" ")+(rounded?" ≈ ":" = ")+fmt(p.offset);
}
const readNumber = readingText;
// A fixed yaw can make a central hexagon look like a single segment. Keep
// three faces and a substantial part of the section visible on first open.
function initialCamera() {
  if (!cut || !vec.norm(planeVector())) return [.48, .47];
  const n = normalizedPlane();
  let best;
  for (const yaw of [.48, .75, 1.08, -.48, -.82, 2.12, 2.42]) for (const pitch of [.53, .68, .4]) {
    const ray = [Math.sin(yaw)*Math.cos(pitch),-Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch)];
    const error = Math.abs(Math.abs(vec.dot(n, ray)) - .61) + .043 * Math.abs(yaw - .48) + .1 * Math.abs(pitch - .53);
    if (!best || error < best.error) best = { yaw, pitch, error };
  }
  return [best.yaw, best.pitch];
}
const movableApex = sphereModel || (scene.type === "pyramid_dihedral" &&
  (p.AD === undefined || (scene.inputs?.sinSquared === undefined && p.sinTarget === undefined)));
const stages = sphereModel
  ? ["两平面垂直", "构造外接球", "量异面角"]
  : cut
  ? ["定位截平面", "交点与顺序", "测量截面"]
  : parallel
    ? ["正投影 AB", "比较 AD 与 BC", "选择平面 PBC"]
    : heightModel
      ? ["核对侧棱", "画出垂足", "计算高"]
      : projectionModel ? ["选择底面", "画出垂线", "计算体积"] : ["看原几何体", "选择共棱", "量二面角"];
let active = sphereModel || parallel ? 1 : 2;
let [yaw, pitch] = initialCamera();
let sliceView = null, hover = null, netSize = null;
let scale = 1,
  sol,
  frame = 0,
  drag = null,
  hitEdge = null,
  apexHandle = null;
let width = 1,
  height = 1,
  heightView = null;
let net, netBounds, showingNet = false, progress = 0;
let lightMode=true, mint, amber, paper, dim, cyan;
function applyPalette(value){
  lightMode = value!=="ink";
  byId("theme").value=lightMode?"paper":"ink";
  document.documentElement.dataset.theme=byId("theme").value;
  [mint,amber,paper,dim,cyan] = lightMode
    ? ["#007b71","#ba520a","#193640","#65808a","#2367a5"]
    : ["#a9e3ca","#ffca80","#e0ede0","#729184","#78b8d0"];
}
applyPalette("paper");
byId("theme").onchange=e=>{
  applyPalette(e.target.value);schedule();
  parent.postMessage({type:"learning:appearance",theme:byId("theme").value},"*");
};
function sectionName(i){
  const name=boot.sectionNames?.[i];
  if(!name || !Object.entries(scene.parameters).every(([key,value])=>p[key]===value))return String(i+1);
  return name.replaceAll("_1","₁");
}
function solve() {
  if (sphereModel) return rightPyramidSphere(p);
  if (cut) return boxSection(p);
  if (heightModel) return rectangularPyramid(p, scene.inputs);
  if (projectionModel) return solidProjection(scene.inputs);
  if (scene.type === "solid_dihedral") return solidDihedral(scene.inputs);
  return pyramid(scene.type, p, scene.inputs);
}
function updateModel(report = false) {
  try {
    sol = solve();
    const key = cut ? boxSize().join(",") : null;
    if (!cut || netSize !== key || !net) net = solidNet(sol.points, sol.faces);
    netSize = key;
    if (cut) { fitOffsetControl();planeRule.textContent=equation(); }
    netBounds = undefined;
    byId("issue").textContent = "";
    if (cut) byId("scan").disabled = false;
    const available = Object.entries(sol.measurements);
    const keys = sphereModel
      ? ["sphereHeight", "sphereRadius", "lineCosine", "lineAngle"]
      : cut
      ? ["vertices", "sectionArea"]
      : parallel
        ? ["AD", "linePlaneAngle", "parallel"]
        : heightModel ? ["footX", "footY", "height"]
        : projectionModel ? ["distance", "baseArea", "volume"]
        : sol.measurements.AD === undefined
          ? ["dihedral", "sine", "cosine"]
          : ["AD", "dihedral", "sine"];
    const deck = byId("readings");
    deck.replaceChildren();
    for (const key of keys) {
      if (!(key in sol.measurements)) continue;
      const span = document.createElement("div"),
        name = document.createElement("small"),
        value = document.createElement("b");
      name.textContent = def.quantities[key][0];
      if(cut && key==="sectionArea")name.textContent+="（平方单位）";
      const unit = def.quantities[key][1];
      value.textContent =
        (key === "parallel"
          ? sol.measurements[key]
            ? "是"
            : "否"
          : key === "AD" && sol.exact
            ? sol.exact.AD
            : readNumber(sol.measurements[key])) + (unit === "°" ? "°" : "");
      value.dataset.measure = key;
      value.dataset.value = String(sol.measurements[key]);
      if (key !== "parallel") value.title = value.dataset.value + (unit === "°" ? "°" : "");
      span.append(name, value);
      deck.append(span);
    }
    byId("scope").textContent = sol.assumption;
    if (report)
      parent.postMessage(
        {
          type: "learning:config",
          values: { ...p, hiddenEdges: byId("hidden-edges").checked },
          measurements: Object.fromEntries(available),
        },
        "*",
      );
  } catch (e) {
    sol = null;
    net = null;
    byId("issue").textContent = e.message;
    if (cut) { byId("scan").disabled = true;planeRule.textContent=""; }
    byId("scope").textContent = "";
    byId("readings").replaceChildren();
    if (report)
      parent.postMessage(
        {
          type: "learning:config",
          values: { ...p },
          measurements: {},
          valid: false,
        },
        "*",
      );
  }
  byId("net-view").hidden = !net;
  if (!net && showingNet) setView(false);
  if (!showingNet) showExplanation();
  schedule();
}
function schedule() {
  if (!frame)
    frame = requestAnimationFrame(() => {
      frame = 0;
      paint();
    });
}
function path(points, color, lw = 1, dash = [], fill) {
  if (!points.length) return;
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const pt of points.slice(1)) ctx.lineTo(...pt);
  if (fill) {
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
let pendingAnnotations = null;
const lastLabelSide = new Map();
function label(
  pos,
  text,
  color = paper,
  offset = [7, -8],
  font = "italic 16px Georgia,serif",
) {
  if (pendingAnnotations) { pendingAnnotations.push({pt:pos,text,color,font}); return; }
  text = text.replace(/_\{?(\d+)\}?/g, (_,digits) => [...digits].map(n => "₀₁₂₃₄₅₆₇₈₉"[n]).join(""));
  ctx.font = font;
  ctx.lineJoin = "round";
  ctx.strokeStyle = lightMode?"#fffffff5":"#14271ee5";
  ctx.lineWidth = 3.3;
  const x=Math.min(width-ctx.measureText(text).width-3,Math.max(3,pos[0]+offset[0]));
  const y=Math.max(13,Math.min(height-3,pos[1]+offset[1]));
  ctx.strokeText(text,x,y);
  ctx.fillStyle = color;
  ctx.fillText(text,x,y);
}
function dot(pt, r, color) {
  ctx.beginPath();
  ctx.arc(...pt, r, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
}
function drawApexHandle(apex, base, center, pixelsPerUnit, project) {
  const fixed = [apex[0], Math.min(height - 15, base[1] + 12)];
  path([[apex[0], 16], fixed], mint + "66", 1, [2, 4]);
  path([base, apex], mint + "cf", 1.8);
  dot(apex, 10, "#b2f2d22f");
  dot(apex, 5.3, "#163c38");
  ctx.beginPath();
  ctx.arc(...apex, 5.3, 0, 2 * Math.PI);
  ctx.strokeStyle = "#c2f3d4";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const side = apex[0] < center[0] ? -1 : 1;
  label(apex, "拖动 P", mint, [side < 0 ? -46 : 13, 4], "11px sans-serif");
  label([(apex[0] + base[0]) / 2, (apex[1] + base[1]) / 2],
    "PA " + readNumber(p.PA), mint, [9, 0], "11px sans-serif");
  apexHandle = { at: apex, pixelsPerUnit, project };
}
function sphereSurface(project, units, camera) {
  const {center, radius, baseRadius}=sol.sphere;
  const xy=project(center), r=radius*units;
  const sheen=ctx.createRadialGradient(xy[0]-r*.28,xy[1]-r*.35,r*.04,xy[0],xy[1],r);
  sheen.addColorStop(0,"#9bc9e94d");
  sheen.addColorStop(.8,"#477cc82a");
  sheen.addColorStop(1,"#5b91cf3c");
  dot(xy,r,sheen);
  const loop=(point, color, dash=[]) => {
    const curve=Array.from({length:65},(_,i)=>project(point(i*Math.PI/32)));
    path(curve,color,1,dash);
  };
  for(const z of [-.7,-.35,0,.35,.7]){
    const slice=radius*Math.sqrt(1-z*z);
    loop(t=>vec.add(center,[slice*Math.cos(t),slice*Math.sin(t),radius*z]),(lightMode?"#537fc036":"#b1c7eb36"));
  }
  for(const lon of [0,.25,.5,.75].map(n=>Math.PI*n)){
    loop(t=>vec.add(center,[radius*Math.cos(lon)*Math.sin(t),
      radius*Math.sin(lon)*Math.sin(t),radius*Math.cos(t)]),(lightMode?"#537fc02e":"#b1c7eb2e"));
  }
  loop(t=>[center[0]+baseRadius*Math.cos(t),center[1]+baseRadius*Math.sin(t),0],
    (lightMode?"#29826ca0":"#baf2cf9f"),[4,3]);
  ctx.beginPath();
  ctx.arc(...xy,r,0,2*Math.PI);
  ctx.strokeStyle=vec.dot(camera,[0,0,1])>0?(lightMode?"#4b7ab9b6":"#acc7f0a8"):(lightMode?"#487dc6a3":"#a4bfe68f");
  ctx.lineWidth=1.2;
  ctx.stroke();
}
function sphereConstruction(project) {
  const {points,sphere}=sol;
  if (active===0) {
    path(["P","A","B"].map(k=>project(points[k])),mint+"8c",1.6,[],"#95dcb540");
    path(["P","A","D"].map(k=>project(points[k])),amber+"a8",1.6,[],"#ebb46e3e");
    const side=[Math.min(p.AB,p.AD)*.17,Math.min(p.AB,p.AD)*.17,0];
    path([[side[0],0,0],side,[0,side[1],0]].map(project),amber,2);
    return;
  }
  const o=project(sphere.center);
  const foot=project([sphere.center[0],sphere.center[1],0]);
  if (Math.abs(sphere.center[2])>1e-6) path([o,foot],amber,1.5,[4,3]);
  if (active===1) for(const k of sphere.through){
    path([o,project(points[k])],(lightMode?"#4d7dc2ad":"#a9c7f08c"),1.2,[3,4]);
    dot(project(points[k]),3.6,cyan);
  }
  if (active===2) {
    const op=vec.sub(points.P,sphere.center);
    const ac=vec.unit(points.C);
    const same=vec.dot(op,ac)>=0?1:-1;
    const copy=vec.add(sphere.center,vec.mul(ac,sphere.radius*.88*same));
    path([project(points.A),project(points.C)],mint,2.2);
    path([o,project(points.P)],amber,2.5);
    path([o,project(copy)],mint,2.25);
    label(project(copy),"∥ AC",mint);
  }
  dot(o,7,"#80a6ec44");dot(o,3.3,(lightMode?"#305fb0":"#d2e3ff"));label(o,"O",(lightMode?"#255b9e":"#d4e4ff"),[9,13]);
}
addEventListener("huiyu:repaint",paint);
function paint() {
  const look = lightMode && document.documentElement.dataset.look;
  const mist = look === "mist";
  if (width !== canvas.clientWidth || height !== canvas.clientHeight) heightView = null;
  width = canvas.clientWidth;
  height = canvas.clientHeight;
  if (!width || !height) return;
  const dpr = Math.min(2, devicePixelRatio || 1);
  if (
    canvas.width !== Math.round(width * dpr) ||
    canvas.height !== Math.round(height * dpr)
  ) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const light = ctx.createRadialGradient(
    width * 0.46,
    height * 0.35,
    4,
    width * 0.52,
    height * 0.43,
    Math.max(width, height) * 0.8,
  );
  light.addColorStop(0, "#243a3b");
  light.addColorStop(1, "#111c20");
  const backdrop = ctx.createLinearGradient(0, 0, width, height);
  backdrop.addColorStop(0, "#e1f3f2");
  backdrop.addColorStop(.48, "#fbfdff");
  backdrop.addColorStop(1, "#e5ebfa");
  ctx.fillStyle = mist ? backdrop : lightMode?"#ffffff":light;
  ctx.fillRect(0, 0, width, height);
  apexHandle = null;
  sliceView = null;
  if (!sol) return;
  if (showingNet && net) return paintNet();
  const points = sol.points;
  const xs = Object.values(points);
  const center = vec.mul(
    xs.reduce((s, v) => vec.add(s, v), [0, 0, 0]),
    1 / xs.length,
  );
  const size = Math.max(...xs.map((v) => vec.norm(vec.sub(v, center))), 0.01);
  const east = [Math.cos(yaw), Math.sin(yaw), 0],
    camera = [
      Math.sin(yaw) * Math.cos(pitch),
      -Math.cos(yaw) * Math.cos(pitch),
      Math.sin(pitch),
    ];
  const up = vec.cross(camera, east);
  const projection = (xyz) => {
    const d = vec.sub(xyz, center);
    return [vec.dot(d, east), -vec.dot(d, up)];
  };
  const showInset = active > 0 && !heightModel && !projectionModel;
  const right = showInset ? width * (width < 440 ? 0.69 : 0.63) : width;
  const xy = [...xs, ...(sol.projection && active > 0 ? [sol.projection] : [])].map(projection);
  if (sphereModel && active>0) {
    const [x,y]=projection(sol.sphere.center), r=sol.sphere.radius;
    xy.push([x-r,y-r],[x+r,y+r]);
  }
  const xmin = Math.min(...xy.map((v) => v[0])),
    xmax = Math.max(...xy.map((v) => v[0]));
  const ymin = Math.min(...xy.map((v) => v[1])),
    ymax = Math.max(...xy.map((v) => v[1]));
  const units =
    Math.min(
      (right * 0.79) / Math.max(xmax - xmin, cut ? Number.MIN_VALUE : 0.01),
      (height * 0.73) / Math.max(ymax - ymin, cut ? Number.MIN_VALUE : 0.01),
    ) * scale;
  const fitPoint = (xyz) => {
    const [x, y] = projection(xyz);
    return [
      right * 0.49 + (x - (xmin + xmax) / 2) * units,
      height * (cut ? .465 : .5) + (y - (ymin + ymax) / 2) * units,
    ];
  };
  const screen = heightView?.project ?? fitPoint;
  const round = (r) => r.toFixed(1);
  const faces = sol.faces
    .map((face) => {
      const verts = face.map((n) => points[n]);
      const c = vec.mul(
        verts.reduce((s, v) => vec.add(s, v), [0, 0, 0]),
        1 / verts.length,
      );
      let normal = vec.unit(
        vec.cross(vec.sub(verts[1], verts[0]), vec.sub(verts[2], verts[0])),
      );
      if (vec.dot(normal, vec.sub(c, center)) < 0) normal = vec.mul(normal, -1);
      return {
        face,
        normal,
        depth: vec.dot(vec.sub(c, center), camera),
        visible: vec.dot(normal, camera) > 0.0001,
      };
    })
    .sort((a, b) => a.depth - b.depth);
  const span = size * 1.05,
    z0 = Math.min(...xs.map((v) => v[2]));
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, right, height);
  ctx.clip();
  if (sphereModel && active>0) sphereSurface(screen,heightView ? heightView.pixelsPerUnit/up[2] : units,camera);
  for (let i = -4; i <= 4; i++) {
    const t = (i * span) / 4;
    path(
      [
        screen([center[0] - span, center[1] + t, z0]),
        screen([center[0] + span, center[1] + t, z0]),
      ],
      (lightMode?"#367e9014":"#c9e8ce13"),
      0.7,
    );
    path(
      [
        screen([center[0] + t, center[1] - span, z0]),
        screen([center[0] + t, center[1] + span, z0]),
      ],
      (lightMode?"#367e9014":"#c9e8ce13"),
      0.7,
    );
  }
  const floor = Array.from({ length: 45 }, (_, index) => {
    const a = 2 * Math.PI * index / 44;
    return screen([center[0] + size * 0.82 * Math.cos(a),
      center[1] + size * 0.63 * Math.sin(a), z0]);
  });
  if(mist)path(floor,null,0,[],"#375c8910");
  if(!lightMode)path(floor, null, 0, [], "#0a1a2038");
  for (const f of faces.filter((f) => f.visible)) {
    const opacity = 0.08 + 0.13 * Math.abs(vec.dot(f.normal, camera));
    const sheen = ctx.createLinearGradient(right * 0.15, 0, right * 0.8, height);
    if (mist) {
      sheen.addColorStop(0,"#ffffffa8");
      sheen.addColorStop(.52,"rgba(85,198,208," + (opacity+.045) + ")");
      sheen.addColorStop(1,"rgba(64,112,195," + (opacity+.19) + ")");
    } else {
      sheen.addColorStop(0, "rgba(164,235,213," + (opacity + 0.05) + ")");
      sheen.addColorStop(1, "rgba(82,160,195," + (opacity * 0.65) + ")");
    }
    path(
      f.face.map((n) => screen(points[n])),
      null,
      0,
      [],
      sheen,
    );
  }
  const shown = byId("hidden-edges").checked;
  for (const [s, e] of sol.edges) {
    const visible = faces.some(
      (f) => f.visible && f.face.includes(s) && f.face.includes(e),
    );
    if (visible || shown)
      path(
        [screen(points[s]), screen(points[e])],
        visible ? (lightMode?"#304851":"#c5dace") : (lightMode?"#759096":"#7894859c"),
        visible ? (look ? 2 : 1.65) : 1,
        visible ? [] : [4, 4],
      );
  }
  pendingAnnotations = [];
  hitEdge = null;
  if (!cut && sol.common) {
    const [s, e] = sol.common;
    const u = screen(points[s]),
      v = screen(points[e]);
    hitEdge = { u, v };
    if (active >= 1) {
      if (parallel) {
        path(
          ["P", "B", "C"].map((n) => screen(points[n])),
          "#95d6b777",
          1,
          [],
          active === 2 ? "#7acc9a40" : "#70aa8f11",
        );
        path([screen(points.B), screen(points.C)], mint, 3);
        path([u, v], amber, 3);
      } else {
        for (const [i, n] of sol.witness.entries()) {
          const side = i ? amber : mint;
          path(
            [u, v, screen(points[n])],
            side + "a8",
            1.2,
            [],
            i ? "#e4af5b44" : "#81ca9c3d",
          );
        }
        path([u, v], paper, 3.1);
        if (active === 2 && sol.rays) {
          const mid = vec.mul(vec.add(points[s], points[e]), 0.5);
          const lens = size * 0.37,
            [r1, r2] = sol.rays;
          const theta = sol.measurements.dihedral / degree;
          const n = vec.sub(r2, vec.mul(r1, vec.dot(r1, r2)));
          const perp =
            vec.norm(n) > 1e-8
              ? vec.unit(n)
              : vec.unit(
                  vec.cross(vec.unit(vec.sub(points[e], points[s])), r1),
                );
          const radial = (f, len) =>
            vec.add(
              mid,
              vec.mul(
                vec.add(
                  vec.mul(r1, Math.cos(theta * f)),
                  vec.mul(perp, Math.sin(theta * f)),
                ),
                len,
              ),
            );
          const arc = Array.from({ length: 33 }, (_, i) =>
            screen(radial(i / 32, lens * 0.58)),
          );
          path([screen(mid), ...arc], "#eac184a0", 0.8, [], "#ddb37c40");
          path(arc, amber, 2.6);
          path([screen(radial(0, lens)), screen(mid)], mint, 2.4);
          path([screen(mid), screen(radial(1, lens))], amber, 2.4);
          dot(screen(mid), 2.5, paper);
          label(
            screen(radial(0.53, lens * 0.83)),
            round(sol.measurements.dihedral) + "°",
            amber,
            [4, -2],
            "bold 13px Georgia,serif",
          );
        }
      }
    }
    if (parallel && active === 0)
      path(
        [screen(points.P), screen(points.B), screen(points.A)],
        amber,
        2,
        [5, 3],
      );
  }
  // Reserve projected points as well as labels. With a rotating prism a cut
  // can be only a few pixels from a vertex even though they are separate in 3D.
  const labelBoxes=[];
  const xyPoints=xs.map(screen);
  const sections=cut ? sol.section.map(screen) : [];
  const projections=xyPoints.concat(sections);
  const edgePixels=sol.edges.map(([a,b])=>[screen(points[a]),screen(points[b])]);
  function annotate(pt,text,color,font) {
    const [x,y]=pt;
    if(x<0||x>right||y<0||y>height)return;
    ctx.font=font;
    const w=Math.ceil(ctx.measureText(text).width)+4,h=17;
    const sx=x<right/2?-1:1,sy=y<height/2?-1:1;
    let best;
    for(const gap of [5,14,25,40,62]) for(const [dx,dy] of [[sx,sy],[sx,-sy],[-sx,sy],[-sx,-sy],[0,sy],[sx,0],[0,-sy],[-sx,0]]){
      const cx=x+dx*(gap+w/2),cy=y+dy*(gap+h/2-2);
      const l=cx-w/2,t=cy-h/2;
      if(l<2||l+w>=right-1||t<1||t+h>=height-(cut?31:1))continue;
      const near=([u,v],a,b)=>Math.abs(u-cx)<(w+a)/2 && Math.abs(v-cy)<(h+b)/2;
      const overlap=labelBoxes.some(box=>near(box,box[2]+3,box[3]+2));
      const onPoint=projections.some(p=>near(p,6,6));
      const crosses=edgePixels.some(([[x0,y0],[x1,y1]])=>{
        const vx=x1-x0,vy=y1-y0;
        const d=Math.max(0,Math.min(1,((cx-x0)*vx+(cy-y0)*vy)/(vx*vx+vy*vy||1)));
        return near([x0+d*vx,y0+d*vy],0,-3);
      });
      const side=dx+","+dy;
      const cost=gap+2000*overlap+150*onPoint+16*crosses-(lastLabelSide.get(text)===side?3:0);
      if(!best||cost<best.cost)best={l,t,cx,cy,cost,gap,side};
    }
    if(!best)return;
    lastLabelSide.set(text,best.side);
    if(best.gap>5)path([pt,[best.cx,best.cy]],color+"88",.9);
    labelBoxes.push([best.cx,best.cy,w,h]);
    label(pt,text,color,[best.l+2-x,best.t+13-y],font);
  }
  if (cut) {
    const local = drag?.pick;
    sliceView=sliceUI.view({size:boxSize(),box:sol,section:sol.section,n:planeVector(),offset:p.offset,
      screen,eye:camera,frame:{l:9,r:right-9,t:7,b:height-39},gesture:local,vertices:active>0});
    const obstacles=sliceUI.draw(ctx,sliceView,{showHandles:!!look,section:mist?"#aa420a":amber,fill:mist?"#ff9820":lightMode?"#f8aa3e":"#dc9547",
      ink:paper,paper:lightMode?"#ffffff":"#162b2c",blue:lightMode?"#225ca2":"#85c6ff",muted:dim,
      active:active>0,gesture:local,hover,showHidden:shown});
    labelBoxes.push(...obstacles.map(({x,y,w,h})=>[x,y,2*w,2*h]));
    if(sliceView.orbit)edgePixels.push([sliceView.orbit.root,sliceView.orbit.tip]);
    if(sections.length>1)for(const [i,xy] of sections.entries())edgePixels.push([xy,sections[(i+1)%sections.length]]);
    const {bounds,rail,railX}=sliceView;
    if(rail.span>148){
      for(const f of [0,.5,1]){
        const x=railX(bounds.at(f)),tag=f*100+"%";
        ctx.textAlign="center";ctx.font="10px system-ui";ctx.fillStyle=dim;
        ctx.fillText(tag,x,rail.y+16);ctx.textAlign="left";
      }
    }
    if (active>0) for(const [i,v] of sections.entries()) {
      const name=sectionName(i);
      const tag=active===1 && name!==String(i+1) ? (i+1)+" "+name : name;
      if(!xyPoints.some(([x,y])=>Math.hypot(x-v[0],y-v[1])<1))label(v,tag,amber,[0,0],"600 13px system-ui");
    }
  }
  if (heightModel) {
    if (active === 0) {
      for (const [i, name] of ["A", "B", "C", "D"].entries()) {
        const mid = vec.mul(vec.add(points[name], points.P), 0.5);
        label(screen(mid), readNumber(sol.lateralEdges[i]), mint, [6, -4], "12px system-ui");
      }
    } else {
      const h = screen(sol.projection), a = screen(points.A), apex = screen(points.P);
      if (active === 2) path([apex, h, a], (lightMode?"#be5c0cc9":"#ffca8099"), 1.2, [], "#e1b36934");
      path([a, h], cyan, 2, [4, 4]);
      path([apex, h], amber, 2.6);
      dot(h, 3, amber);
      label(h, "H", amber);
      if (active === 2) label(screen(vec.mul(vec.add(sol.projection, points.P), 0.5)), "PH", amber);
    }
  }
  if (projectionModel) {
    const poly = sol.plane.map((name) => screen(points[name]));
    const apex = screen(points[sol.heightPoint]);
    if (active === 2) for (const xy of poly) path([apex, xy], (lightMode?"#c0570fac":"#ffca808f"), 1.45, [4, 3]);
    path(poly, mint, 1.8, [], "#85d7bf48");
    if (active > 0) {
      const foot = screen(sol.projection);
      path([apex, foot], amber, 2.5);
      dot(foot, 3, amber);
      label(foot, "H", amber);
    }
  }
  if (sphereModel) sphereConstruction(screen);
  const centerScreen = screen(center);
  for (const [name, v] of Object.entries(points)) {
    const xy = screen(v);
    const index = cut && active > 0 ? sol.section.indexOf(v) : -1;
    const alias = index < 0 ? "" : sectionName(index);
    if (index < 0) dot(xy, 2.4, paper);
    label(xy,alias && name!==alias ? name+" · "+alias : name,paper,[0,0],"italic 16px Georgia,serif");
  }
  if (movableApex && controls.has("PA")) {
    const dy = heightView?.pixelsPerUnit ?? units * up[2];
    drawApexHandle(screen(points.P), screen(points.A), centerScreen, dy, screen);
  }
  const labels=pendingAnnotations;
  pendingAnnotations=null;
  // Reserve every construction point before positioning nearby names or measurements.
  projections.push(...labels.map(item=>item.pt));
  labels.sort((a,b)=>Number(Object.hasOwn(points,b.text))-Number(Object.hasOwn(points,a.text)));
  for(const {pt,text,color,font} of labels) annotate(pt,text,color,font);
  ctx.restore();
  if (showInset) drawInset(right);
}
function projectedNet(amount) {
  const position = netPose(net, sol.points, sol.faces, amount);
  const tilt = (1 - amount) * 0.77;
  const along = vec.cross(net.normal, net.east);
  const up = vec.add(vec.mul(along, Math.cos(tilt)), vec.mul(net.normal, Math.sin(tilt)));
  const camera = vec.cross(net.east, up);
  return position.map((face) => ({
    ...face,
    xy: face.vertices.map((v) => [vec.dot(v, net.east), -vec.dot(v, up)]),
    depth: vec.dot(netCenter(face.vertices), camera),
  }));
}
function paintNet() {
  const polys = projectedNet(progress);
  if (!netBounds) {
    const pts = Array.from({length:13}, (_,i) => projectedNet(i/12))
      .flatMap(faces => faces.flatMap(face => face.xy));
    netBounds = {
      xMin: Math.min(...pts.map(v => v[0])), xMax: Math.max(...pts.map(v => v[0])),
      yMin: Math.min(...pts.map(v => v[1])), yMax: Math.max(...pts.map(v => v[1])),
    };
  }
  const { xMin, xMax, yMin, yMax } = netBounds;
  const zoom = Math.min(width * 0.76 / (xMax - xMin || 1), height * 0.75 / (yMax - yMin || 1));
  const screen = ([x, y]) => [width / 2 + (x - (xMin + xMax) / 2) * zoom,
    height / 2 + (y - (yMin + yMax) / 2) * zoom];
  for (let x = width % 24 / 2; x < width; x += 24) path([[x, 0], [x, height]], (lightMode?"#367e9018":"#add8dd12"));
  for (let y = height % 24 / 2; y < height; y += 24) path([[0, y], [width, y]], (lightMode?"#367e9018":"#add8dd12"));
  const colors = lightMode ? ["#2367a5","#18785a","#a8670b","#365ba3","#087688"] : ["#86c8e5", "#9adbbc", "#e8d59b", "#9bbce8", "#a3dbd9"];
  const handles = [];
  const inset = (points) => points.map(screen);
  for (const face of polys.sort((a, b) => a.depth - b.depth || a.index - b.index)) {
    const xy = inset(face.xy), color = face.index === net.base ? mint : colors[face.index % colors.length];
    path(xy, color, 1.6, [], color + (face.index === net.base ? "56" : "32"));
    if (face.edge) {
      const [a, b] = face.edge.map((name) => xy[face.names.indexOf(name)]);
      path([a, b], amber, 2, [4, 3]);
    }
    if (progress > 0.58) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (progress - .58) / .34);
      const center = xy.reduce(([x, y], v) => [x + v[0] / xy.length, y + v[1] / xy.length], [0, 0]);
      label(center, face.names.join(""), color, [-face.names.length * 4, 4], "12px system-ui");
      for (const [i, point] of xy.entries()) {
        if (handles.some((v) => Math.hypot(v[0] - point[0], v[1] - point[1]) < 3)) continue;
        handles.push(point);
        dot(point, 2.5, paper);
        const dx = point[0] >= center[0] ? 5 : -12;
        label(point, face.names[i], paper, [dx, point[1] >= center[1] ? 13 : -6], "italic 13px Georgia");
      }
      ctx.restore();
    }
  }
  label([15, height - 15], "橙色虚线 · 折痕", amber, [0, 0], "11px system-ui");
}
function showProgress(value) {
  progress = value;
  const percent = Math.round(value * 100);
  byId("net-progress").value = percent;
  byId("net-value").value = percent + "%";
  schedule();
}
const netPlayback = createScenePlayback(showProgress, () => {
  byId("play-net").textContent = "播放展开";
});
function stopNet() {
  netPlayback.stop();
  byId("play-net").textContent = "播放展开";
}
function playNet() {
  if (netPlayback.active) return stopNet();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return showProgress(progress === 1 ? 0 : 1);
  if (progress === 1) showProgress(0);
  byId("play-net").textContent = "暂停";
  netPlayback.start(progress, [
    { from: 0, to: .5, duration: 2200, hold: 680, ease: true },
    { from: .5, to: 1, duration: 1900, ease: true },
  ], () => Number(byId("net-speed").value));
}
function setView(next) {
  stopScan();
  heightView = null;
  showingNet = next;
  if(cut)planeRule.hidden=next;
  stopNet();
  byId("solid-view").setAttribute("aria-pressed", String(!next));
  byId("net-view").setAttribute("aria-pressed", String(next));
  byId("space-controls").hidden = next;
  byId("net-controls").hidden = !next;
  canvas.setAttribute("aria-label", next ? "多面体沿公共棱展开" : cut ? cutDescription : "可旋转空间图形，拖动或使用方向键旋转，Home 恢复视角");
  canvas.dataset.gesture = next ? "fold" : "rotate";
  if(next)byId("explain").textContent="在图上左右拖动可收合或展开。各面绕橙色公共棱转动，棱长保持不变。";
  else showExplanation();
  if (next && progress === 0 && !matchMedia("(prefers-reduced-motion: reduce)").matches) playNet();
  schedule();
}
byId("solid-view").onclick = () => setView(false);
byId("net-view").onclick = () => setView(true);
byId("play-net").onclick = playNet;
byId("net-progress").oninput = (e) => {stopNet(); showProgress(e.target.valueAsNumber / 100);};
function drawInset(left) {
  const w = width - left,
    cx = left + w / 2,
    cy = height * 0.51,
    r = Math.min(w * 0.31, height * 0.24);
  path(
    [
      [left, 16],
      [left, height - 16],
    ],
    lightMode?"#dae5e9":"#bddac22e",
  );
  const caption = (txt, y, color = dim, font = "11px system-ui") => {
    ctx.textAlign = "center";
    ctx.font = font;
    ctx.fillStyle = lightMode && color!==amber ? "#415764" : color;
    ctx.fillText(txt, cx, y, w-5);
    ctx.textAlign = "left";
  };
  if (sphereModel) {
    if (active===1) {
      const { center, radius }=sol.sphere;
      const h=center[2]/radius*r;
      const y=cy-h;
      caption("球心与底面",cy-r-28,"#cbdcf4");
      dot([cx,y],r,"#8eb6ed2b");
      path([[cx-r*.95,cy],[cx+r*.95,cy]],mint,1.6,[4,3]);
      if(Math.abs(h)>1) path([[cx,y],[cx,cy]],amber,1.5,[3,3]);
      dot([cx,y],3.8,(lightMode?"#305fb0":"#d2e3ff"));label([cx,y],"O",(lightMode?"#305fb0":"#d2e3ff"));
      const value=" = "+readNumber(center[2]), yLabel=cy+r+28;
      ctx.fillStyle=amber;ctx.font="italic 16px Georgia";
      const ow=ctx.measureText("O").width;
      ctx.font="italic 11px Georgia";const zw=ctx.measureText("z").width;
      ctx.font="16px Georgia";const start=cx-(ow+zw+ctx.measureText(value).width)/2;
      ctx.font="italic 16px Georgia";ctx.fillText("O",start,yLabel);
      ctx.font="italic 11px Georgia";ctx.fillText("z",start+ow,yLabel+3);
      ctx.font="16px Georgia";ctx.fillText(value,start+ow+zw,yLabel);
      return;
    }
    const theta=sol.measurements.lineAngle/degree;
    const ray=a=>[cx+r*Math.cos(a),cy-r*Math.sin(a)];
    const arc=Array.from({length:33},(_,i)=>ray(theta*i/32));
    path([[cx,cy],...arc],null,0,[],"#e7b16538");
    path(arc,amber,1.8);
    path([[cx,cy],ray(theta)],amber,2.2);
    path([[cx,cy],ray(0)],mint,2.2);
    label(ray(theta),"OP",amber);
    label(ray(0),"∥ AC",mint,[0,15]);
    caption("移到同一点看方向",cy-r-23,"#cbdcf4");
    caption(readNumber(sol.measurements.lineAngle)+"°",cy+r+23,amber,"16px Georgia");
  } else if (!cut && !parallel) {
    const theta = sol.measurements.dihedral / degree;
    const polar = (t) => [cx + r * Math.cos(t), cy - r * Math.sin(t)];
    const start = -0.13,
      end = start + theta;
    const full = Array.from({ length: 55 }, (_, i) => [
      cx + (r + 5) * Math.cos((i * Math.PI * 2) / 54),
      cy + (r + 5) * Math.sin((i * Math.PI * 2) / 54),
    ]);
    path(full, "#a6cbb341", 1, [2, 4]);
    const arc = Array.from({ length: 40 }, (_, i) =>
      polar(start + (theta * i) / 39),
    );
    path([[cx, cy], ...arc, [cx, cy]], null, 0, [], "#e7b16539");
    path(arc, amber, 2);
    for (const [i, ang] of [start, end].entries()) {
      const ink = i ? amber : mint,
        pt = polar(ang);
      path([[cx, cy], pt], ink, 2.6);
      dot(pt, 3.1, ink);
      const sign = Math.cos(ang) > 0 ? 4 : -10;
      label(pt, sol.witness[i], ink, [sign, -4], "italic 14px Georgia");
    }
    dot([cx, cy], 3.4, paper);
    caption("垂直 " + sol.common.join("") + " 的截面", cy - r - 19, "#bed5c5");
    caption(
      sol.measurements.dihedral.toFixed(2) + "°",
      cy + r + 20,
      amber,
      "18px Georgia",
    );
  } else if (cut) {
    const pts = sol.section, un = normalizedPlane();
    const a = Math.hypot(un[0],un[1])>1e-13 ? vec.unit([-un[1],un[0],0]) : [1,0,0], b = vec.cross(un,a);
    const center = vec.mul(pts.reduce(vec.add,[0,0,0]),1/(pts.length||1));
    const flat = pts.map(x => {
      const d = vec.sub(x,center);return [vec.dot(d,a),-vec.dot(d,b)];
    });
    const span = j => Math.max(0,...flat.map(q=>Math.abs(q[j])))*2;
    const fit = Math.min((w-Math.min(50,w*.36))/span(0),(height-108)/span(1));
    const k = Number.isFinite(fit) ? fit : 1;
    const points = flat.map(([x,y])=>[cx+k*x,cy+k*y]);
    const perimeter = pts.reduce((sum,p,i)=>sum+vec.norm(vec.sub(p,pts[(i+1)%pts.length])),0);
    ctx.save();
    ctx.beginPath();ctx.rect(left+1,0,w-2,height);ctx.clip();
    caption(w<130?"截面正视图":"沿法向看截面",24,dim,"600 12px system-ui");
    if(!points.length)caption("未相交",cy,dim);
    if(points.length>1){
      const order=10**Math.floor(Math.log10(Math.min(46,w*.25)/k));
      const step=[1,2,5,10].map(n=>n*order).find(x=>x*k>=Math.min(25,w*.17))??10*order;
      const grid=step*k;
      if(grid>4&&Number.isFinite(grid)){
        const ink=lightMode?"#dbe7ec":"#8caaa646";
        for(let x=cx-Math.floor((w/2-9)/grid)*grid;x<width-8;x+=grid)path([[x,42],[x,height-47]],ink,.65);
        for(let y=cy-Math.floor((cy-42)/grid)*grid;y<height-47;y+=grid)path([[left+9,y],[width-9,y]],ink,.65);
        const x=left+9,y=height-36;
        path([[x,y-3],[x,y],[x+grid,y],[x+grid,y-3]],dim,1);
        ctx.fillStyle=dim;ctx.font="11px system-ui";
        ctx.fillText(readNumber(step),x+grid+4,y+3,w-grid-17);
      }
    }
    path(points.length>2?[...points,points[0]]:points,amber,2.35,[],points.length>2?"#e4ac5c67":undefined);
    const occupied=[];
    for (const [i,pt] of points.entries()) {
      dot(pt,4,lightMode?"#ffffff":"#183537");dot(pt,3,amber);
      const tag=sectionName(i);
      const font="600 12px system-ui";ctx.font=font;
      const size=ctx.measureText(tag).width/2;
      let best;
      const theta=Math.atan2(pt[1]-cy,pt[0]-cx);
      for(const gap of [15,26,38,51])for(const shift of [0,.66,-.66,1.35,-1.35,2.1,-2.1,Math.PI]){
        const x=pt[0]+(gap+size*.5)*Math.cos(theta+shift),y=pt[1]+gap*Math.sin(theta+shift);
        if(x-size<left+3||x+size>width-3||y<40||y>height-44)continue;
        const overlap=occupied.some(q=>Math.abs(q.x-x)<q.size+size+4&&Math.abs(q.y-y)<16);
        const covers=points.some(q=>Math.abs(q[0]-x)<size+6&&Math.abs(q[1]-y)<10);
        const cost=gap+Math.abs(shift)*4+400*covers+2000*overlap;
        if(!best||cost<best.cost)best={x,y,size,cost,gap};
      }
      if(!best)continue;
      occupied.push(best);
      if(best.gap>16)path([pt,[best.x,best.y]],amber+"99",.8);
      label([best.x-size,best.y+4],tag,amber,[0,0],font);
    }
    ctx.restore();
    const note=["无截面","仅有一个交点","交集为线段"][pts.length];
    caption(note || (w>178?pts.length+" 个顶点  ·  ":"")+"周长 "+readNumber(perimeter),height-16,amber,"600 12px system-ui");
  } else {
    caption("底面正投影", cy - r - 19, "#bed5c5");
    const pts = Object.entries(sol.points).filter(([k]) => k !== "P");
    const px = pts.map(([, v]) => v[0]),
      py = pts.map(([, v]) => v[1]);
    const lo = [Math.min(...px), Math.min(...py)],
      hi = [Math.max(...px), Math.max(...py)];
    const sc = (1.65 * r) / Math.max(0.001, hi[0] - lo[0], hi[1] - lo[1]);
    const xy = Object.fromEntries(
      pts.map(([name, u]) => [
        name,
        [
          cx + (u[0] - (lo[0] + hi[0]) / 2) * sc,
          cy - (u[1] - (lo[1] + hi[1]) / 2) * sc,
        ],
      ]),
    );
    path(
      ["A", "B", "C", "D", "A"].map((n) => xy[n]),
      "#8cac98",
      1.2,
      [],
      "#89c9a31d",
    );
    path([xy.A, xy.D], amber, 2.4);
    path([xy.B, xy.C], mint, 2.4);
    for (const [name, pos] of Object.entries(xy))
      label(pos, name, paper, [2, -3], "italic 12px Georgia");
    caption(
      sol.measurements.parallel ? "AD ∥ BC" : "观察 AD 与 BC",
      cy + r + 22,
      amber,
    );
  }
}
const stageKeys=sphereModel?["planes","sphere","angle"]:cut?["section","vertices","area"]:
  parallel?["projection","parallel","plane"]:heightModel?["edges","foot","height"]:
  projectionModel?["base","foot","volume"]:["solid","edge","dihedral"];
function showExplanation() {
  const node=byId("explain"),markup=boot.stepsHTML[active];
  if(sol && markup)node.innerHTML=markup;
  else node.textContent=sol?.steps[active]||"";
}
function setStage(i,manual=false) {
  stopScan();
  if (showingNet) setView(false);
  heightView = null;
  active = i;
  [...byId("stages").children].forEach((b, n) =>
    b.setAttribute("aria-pressed", String(n === i)),
  );
  showExplanation();
  if(manual && parent!==window) {
    parent.postMessage({type:"learning:user-control"},"*");
    parent.postMessage({type:"learning:select-step",index:i,locate:true},"*");
  }
  schedule();
}
for (const [i, s] of stages.entries()) {
  const b = document.createElement("button");
  b.textContent =
    s === "选择共棱"
      ? s + " " + (scene.inputs?.common || ["C", "P"]).join("")
      : s;
  b.onclick = () => setStage(i,true);
  byId("stages").append(b);
}
byId("kind").textContent = def.title;
const controls = new Map();
let offsetSlider;
function fitOffsetControl() {
  const bounds = sliceUI.supports(boxSize(),planeVector());
  const field = def.fields.offset;
  offsetSlider.min=Math.max(field.min,Math.min(p.offset,bounds.at(-.15)));
  offsetSlider.max=Math.min(field.max,Math.max(p.offset,bounds.at(1.15)));
  offsetSlider.value=p.offset;
}
for (const [key, field] of Object.entries(def.fields)) {
  if (!(key in p)) continue;
  const label = document.createElement("label");
  label.className = "control";
  const title = document.createElement("span");
  title.textContent = field.label;
  const slider = document.createElement("input"),
    input = document.createElement("input");
  slider.type = "range";
  if(key==="offset" && cut)offsetSlider=slider;
  input.type = "number";
  slider.setAttribute("aria-label", field.label);
  input.setAttribute("aria-label", field.label + " 数值");
  const base = Math.max(Math.abs(p[key]), 1);
  const low =
    key === "sinTarget"
      ? 0.01
      : Math.max(
          field.min,
          field.min < 0 ? -4 * base : Math.max(field.min, base / 8),
        );
  const high = key === "sinTarget" ? 0.99 : Math.min(field.max, 4 * base);
  Object.assign(slider, {
    min: Math.min(low, p[key]),
    max: Math.max(high, p[key]),
    step: "any",
    value: p[key],
  });
  Object.assign(input, {
    min: field.min,
    max: field.max,
    step: "any",
    value: String(p[key]),
  });
  function set(v) {
    if (!Number.isFinite(v) || v < field.min || v > field.max) return false;
    p[key] = v;
    slider.min = Math.min(Number(slider.min), v);
    slider.max = Math.max(Number(slider.max), v);
    slider.value = v;
    input.value = String(v);
    return true;
  }
  slider.oninput = () => {
    stopScan();
    heightView = null;
    if (set(slider.valueAsNumber)) updateModel(true);
  };
  input.onchange = () => {
    stopScan();
    heightView = null;
    if (!set(input.valueAsNumber)) input.value = String(p[key]);
    updateModel(true);
  };
  label.append(title, slider, input);
  byId("parameters").append(label);
  controls.set(key, set);
}
const reset = document.createElement("button");
reset.textContent = "恢复题设";
reset.className = "reset";
reset.onclick = () => {
  stopScan();heightView = null;hover=null;
  for (const [k, set] of controls) set(scene.parameters[k]);
  if(cut)home();
  updateModel(true);
};
byId("parameters").append(reset);
// n and d are homogeneous coordinates. If a drag reaches an input bound,
// rescale all four together so the plane still goes through the picked point.
let lastReport = -Infinity;
function moveSection({ n, offset }, force = false) {
  const keys=["nx","ny","nz","offset"],values=[...n,offset];
  const factor=Math.max(1,...values.map((x,i)=>Math.abs(x)/def.fields[keys[i]].max));
  if(!Number.isFinite(factor))return;
  for(const [i,key] of keys.entries()){
    const {min,max}=def.fields[key];
    controls.get(key)(Math.min(max,Math.max(min,values[i]/factor)));
  }
  const now=performance.now(),report=force || now-lastReport>=95;
  if(report)lastReport=now;
  updateModel(report);
}
let scan;
function stopScan() {
  if(!scan)return;
  scan.stop();scan=null;
  byId("scan").textContent="扫过盒子";
  byId("scan").setAttribute("aria-pressed","false");
  updateModel(true);
}
if(cut){
  byId("drag-tip").textContent="拖切面平移 · 拖交点沿棱移动 · 拖蓝点转法向";
  canvas.setAttribute("aria-label",cutDescription);
  const button=byId("scan");
  button.hidden=false;
  button.onclick=()=>{
    if(scan)return stopScan();
    if(!sol)return;
    const n=planeVector(), bounds=sliceUI.supports(boxSize(),n);
    let origin=bounds.fraction(p.offset);
    const update=f=>moveSection({n,offset:bounds.at(f)});
    const marks=Array.from(new Set(bounds.levels.map(bounds.fraction).concat(.5))).sort((a,b)=>a-b);
    if(matchMedia("(prefers-reduced-motion: reduce)").matches){
      const next=marks.find(x=>x>origin+1e-9)??0;
      return moveSection({n,offset:bounds.at(next)},true);
    }
    if(origin<0||origin>=1){origin=0;update(0);}
    scan=createScenePlayback(update,stopScan);
    button.textContent="暂停";button.setAttribute("aria-pressed","true");
    scan.start(origin,marks.slice(1).map((to,i)=>({from:marks[i],to,duration:(to-marks[i])*6600,
      hold:to<1?430:0})),()=>1);
  };
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stopScan();});
}
if (movableApex) byId("drag-tip").textContent = sphereModel ?
  "拖 P 改高，观察球心离开或回到底面" : "拖 P 改高 · 拖空白旋转 · 点共棱看截面";
function home() {
  heightView = null;
  [yaw,pitch] = initialCamera();
  scale = 1;
  schedule();
}
function rotate(dx, dy) {
  heightView = null;
  yaw += dx;
  pitch = Math.max(-1.32, Math.min(1.32, pitch + dy));
  schedule();
}
byId("home").onclick = home;
function overApex(e) {
  if (!apexHandle) return false;
  const box = canvas.getBoundingClientRect();
  return Math.hypot(e.clientX - box.left - apexHandle.at[0],
    e.clientY - box.top - apexHandle.at[1]) <= 20;
}
function sectionPick(e, start = false) {
  if (!sliceView || showingNet) return null;
  const rect=canvas.getBoundingClientRect();
  return sliceView[start ? "start" : "hit"](e.clientX-rect.left,e.clientY-rect.top);
}
canvas.onpointerdown = (e) => {
  if (e.button !== 0 || drag) return;
  stopScan();hover=null;
  const pick=sectionPick(e,true);
  const kind = showingNet ? "fold" : overApex(e) ? "height" : pick?.kind ?? "rotate";
  if (kind === "fold") stopNet();
  if (kind === "height") heightView = apexHandle;
  drag = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    ox: e.clientX,
    oy: e.clientY,
    kind,
    pick,
    ...(kind === "height" && { handle: apexHandle, value: p.PA, reported: -Infinity }),
    ...(kind === "fold" && { value: progress }),
  };
  canvas.dataset.gesture = kind;
  canvas.setPointerCapture(e.pointerId);
  if (pick?.kind==="rail") moveSection(pick.move(0,0),true);
  else if (pick) schedule();
  if (pick && parent!==window) parent.postMessage({type:"learning:user-control"},"*");
};
canvas.onpointermove = (e) => {
  if (!drag) {
    const next=sectionPick(e);
    if(hover?.kind!==next?.kind || hover?.mark?.index!==next?.mark?.index){hover=next;schedule();}
    canvas.dataset.gesture = showingNet ? "fold" : overApex(e) ? "height" : next?.kind ?? "rotate";
    return;
  }
  if (drag.id !== e.pointerId) return;
  if (drag.pick) {
    const moved=drag.pick.move(e.clientX-drag.ox,e.clientY-drag.oy);
    if(moved)moveSection(moved);
    return;
  }
  if (drag.kind === "fold") {
    showProgress(Math.max(0, Math.min(1, drag.value + (e.clientX - drag.ox) / (width * 0.7))));
    return;
  }
  if (drag.kind === "height") {
    const { min, max } = def.fields.PA;
    const dy = e.clientY - drag.oy;
    const value = drag.value - dy / drag.handle.pixelsPerUnit;
    const limited = Math.max(min, Math.min(max, value));
    if (controls.get("PA")(limited)) {
      const now=performance.now(),report=now-drag.reported>=120;
      if(report)drag.reported=now;
      updateModel(report);
    }
    return;
  }
  rotate(-(e.clientX - drag.x) * 0.012, (e.clientY - drag.y) * 0.012);
  drag.x = e.clientX;
  drag.y = e.clientY;
};
canvas.onpointerup = (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  const { kind, pick } = drag;
  if (
    kind === "rotate" &&
    hitEdge &&
    !parallel &&
    Math.hypot(e.clientX - drag.ox, e.clientY - drag.oy) < 5
  ) {
    const r = canvas.getBoundingClientRect(),
      px = e.clientX - r.left,
      py = e.clientY - r.top,
      { u, v } = hitEdge;
    const dx = v[0] - u[0],
      dy = v[1] - u[1],
      d = dx * dx + dy * dy;
    const t = Math.max(
      0,
      Math.min(1, d ? ((px - u[0]) * dx + (py - u[1]) * dy) / d : 0),
    );
    if (Math.hypot(px - u[0] - t * dx, py - u[1] - t * dy) < 14) setStage(2,true);
  }
  drag = null;
  if (kind === "height" || pick) { heightView=null; updateModel(true); }
};
canvas.onpointerleave = () => { if(hover && !drag){hover=null;schedule();} };
canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
  if (drag?.id !== e.pointerId)return;
  if (drag?.kind === "height" || drag?.pick) {
    heightView=null; drag = null;
    updateModel(true);
  }
  drag = null;
};
canvas.onkeydown = (e) => {
  if (showingNet) {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
      e.preventDefault();
      stopNet();
      const next = e.key === "Home" ? 0 : e.key === "End" ? 1 :
        progress + (e.key === "ArrowRight" ? 0.05 : -0.05);
      showProgress(Math.max(0, Math.min(1, next)));
    }
    return;
  }
  const cmds = {
    ArrowLeft: [-0.08, 0],
    ArrowRight: [0.08, 0],
    ArrowUp: [0, 0.08],
    ArrowDown: [0, -0.08],
  };
  if(cut && sol && e.shiftKey && (e.key==="ArrowLeft" || e.key==="ArrowRight")){
    e.preventDefault();stopScan();
    const n=planeVector(), bounds=sliceUI.supports(boxSize(),n);
    const t=Math.max(-.15,Math.min(1.15,bounds.fraction(p.offset)+(e.key==="ArrowLeft"?-.01:.01)));
    return moveSection({n,offset:bounds.at(t)},true);
  }
  if (e.key === "Home") {
    e.preventDefault();
    home();
  } else if (cmds[e.key]) {
    e.preventDefault();
    rotate(...cmds[e.key]);
  }
};
byId("hidden-edges").onchange = () => updateModel(true);
addEventListener("message", (e) => {
  if(e.source!==parent)return;
  if(e.data?.type==="learning:cue") {
    const target=e.data.actions?.find(a=>a?.kind==="plot" && stageKeys.includes(a.key));
    if(target)setStage(stageKeys.indexOf(target.key));
    parent.postMessage({type:"learning:cue-result",ticket:e.data.ticket,applied:!!target||e.data.actions?.length===0},"*");
    return;
  }
  if (e.data?.type !== "learning:init") return;
  stopScan();
  applyPalette(e.data.theme);
  for (const [k, set] of controls)
    if (Number.isFinite(e.data.values?.[k])) set(e.data.values[k]);
  if (typeof e.data.values?.hiddenEdges === "boolean")
    byId("hidden-edges").checked = e.data.values.hiddenEdges;
  if(Number.isInteger(e.data.step) && stages[e.data.step]) setStage(e.data.step);
  updateModel(true);
});
new ResizeObserver(schedule).observe(canvas);
updateModel();
setStage(active);
