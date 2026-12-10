import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { gunzipSync } from 'three/addons/libs/fflate.module.js';

const springRest = 1.4875;
const up = new THREE.Vector3(0, 1, 0);
function polyline(color, opacity) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(0),3));
  const material = new THREE.LineBasicMaterial({color, transparent:true, opacity});
  const line = new THREE.Line(geometry,material);
  line.frustumCulled=false;
  return line;
}
function setPoints(line, points) {
  line.geometry.dispose();
  line.geometry=new THREE.BufferGeometry().setFromPoints(points);
}
function orbitPosition(x=1.35,y=.95,z=2.6) {
  return new THREE.Vector3(x,y,z).normalize();
}

export async function createRig(canvas, packedAsset, onLost, isBall=false) {
  const gl = new THREE.WebGLRenderer({canvas, antialias:true, alpha:false, powerPreference:'low-power'});
  gl.setPixelRatio(Math.min(window.devicePixelRatio||1, 1.65));
  gl.outputColorSpace=THREE.SRGBColorSpace;
  gl.toneMapping=THREE.ACESFilmicToneMapping; gl.toneMappingExposure=.94;
  gl.shadowMap.enabled=true;gl.shadowMap.type=THREE.PCFShadowMap;
  const scene=new THREE.Scene();scene.background=new THREE.Color(0x21322c);
  scene.fog=new THREE.FogExp2(0x21322c,.044);
  const camera=new THREE.OrthographicCamera(-2,2,1,-1,.02,1000);
  camera.position.set(.6,1.7,2.7);
  const orbit=new OrbitControls(camera,canvas);
  orbit.enablePan=false;orbit.minPolarAngle=.2;orbit.maxPolarAngle=Math.PI*.485;
  orbit.minZoom=.45;orbit.maxZoom=3.4;
  const pmrem=new THREE.PMREMGenerator(gl);
  const room=new RoomEnvironment();
  const env=pmrem.fromScene(room,.035);
  scene.environment=env.texture;scene.environmentIntensity=.69;room.dispose();pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xeefff7,0x32443b,.78));
  const key=new THREE.DirectionalLight(0xffe3b5,2.8);key.castShadow=true;
  key.shadow.mapSize.set(1024,1024);key.shadow.normalBias=.018;key.shadow.bias=-.00025;key.shadow.radius=2.8;
  scene.add(key,key.target);
  const rim=new THREE.DirectionalLight(0xb0efe3,1.95);rim.position.set(-2.5,2,-3.7);scene.add(rim);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(1000,1000),new THREE.MeshStandardMaterial({color:0x263d34,roughness:.84,metalness:.08}));
  floor.rotation.x=-Math.PI/2;floor.position.y=-.005;floor.receiveShadow=true;scene.add(floor);
  const floorGrid=new THREE.GridHelper(40,80,0x708479,0x52635a);floorGrid.material.transparent=true;floorGrid.material.opacity=.16;floorGrid.position.y=.001;scene.add(floorGrid);
  const traced=polyline(0xffb76c,.95),guide=polyline(0xa0c2aa,.26),comparison=polyline(0x80cfe5,.75);
  scene.add(traced,guide,comparison);
  const arrow=new THREE.ArrowHelper(up,new THREE.Vector3(),.1,0xdaf6a6,.05,.035);scene.add(arrow);
  const landing=new THREE.Mesh(new THREE.RingGeometry(.052,.069,32),new THREE.MeshBasicMaterial({color:0xffbf68,side:THREE.DoubleSide}));
  landing.rotation.x=-Math.PI/2;scene.add(landing);
  const bytes=Uint8Array.from(atob(packedAsset),c=>c.charCodeAt(0));
  const raw=gunzipSync(bytes);
  const gltf=await new GLTFLoader().parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),'');
  const asset=gltf.scene,coil=asset.getObjectByName('Coil'),slider=asset.getObjectByName('Slider'),deck=asset.getObjectByName('Deck'),support=asset.getObjectByName('Support');
  if(!coil||!slider||!support||!deck)throw Error('模型缺少装置节点');
  asset.traverse(n=>{if(n.isMesh){n.castShadow=true;n.receiveShadow=true;}});
  if(isBall){
    for(const child of slider.children)child.visible=false;
    const sphere=new THREE.Mesh(new THREE.SphereGeometry(.105,40,20),new THREE.MeshStandardMaterial({color:0xdd9c55,roughness:.24,metalness:.74}));
    sphere.position.y=.105;sphere.castShadow=true;slider.add(sphere);
  }
  scene.add(asset);
  const target=new THREE.Vector3();let rigHeight=.8, range=1, longitudinal=1, view='detail', pending=0, dead=false, userOrbit=false;
  let positions=[];
  const draw=()=>{pending=0;if(!dead)gl.render(scene,camera)};
  function invalidate(){if(!dead&&!pending)pending=requestAnimationFrame(draw)}
  orbit.addEventListener('change',invalidate);
  orbit.addEventListener('start',()=>{userOrbit=true});
  const bounds={width:1,height:1};
  function fit(force=false) {
    const aspect=bounds.width/bounds.height;
    const close=view==='detail';
    let width,vertical;
    if(close){
      target.set(-.98*longitudinal,rigHeight-.03,0);
      width=2.73*longitudinal;vertical=Math.max(.91,width/aspect);
    } else {
      const widthWorld=2.1*longitudinal+range;
      target.set((range-2.1*longitudinal)*.48,rigHeight*.49,.02);
      vertical=Math.max(.95,1.42*rigHeight+.42,(widthWorld*1.23+.35)/aspect);
    }
    const direction=userOrbit&&!force?camera.position.clone().sub(orbit.target).normalize():close?orbitPosition():orbitPosition(.32,.64,2.8);
    camera.left=-vertical*aspect/2;camera.right=-camera.left;camera.top=vertical/2;camera.bottom=-camera.top;
    const distance=Math.max(5,rigHeight*2+range*1.4+3);
    camera.far=Math.max(150,distance*3);camera.position.copy(target).addScaledVector(direction,distance);
    if(force){camera.zoom=1;userOrbit=false}
    orbit.target.copy(target);camera.updateProjectionMatrix();orbit.update();invalidate();
  }
  function resize(){
    bounds.width=Math.max(1,canvas.clientWidth);bounds.height=Math.max(1,canvas.clientHeight);
    gl.setSize(bounds.width,bounds.height,false);fit();
  }
  const observer=new ResizeObserver(resize);observer.observe(canvas);resize();
  const point=s=>new THREE.Vector3(s.x,s.y+.105,0);
  function updatePath(solution, height, compression, firstRange, reference) {
    rigHeight=height; range=Math.max(.15, ...[firstRange, solution.at(solution.end).x,reference?.at(reference.end).x].filter(Number.isFinite));
    longitudinal=Math.max(1,(compression+.24)/springRest);
    asset.position.y=height;deck.scale.x=longitudinal;support.scale.x=longitudinal;support.scale.y=Math.max(.01,height-.18);support.position.y=-.18;support.visible=height>.185;
    coil.position.x=-1.62*longitudinal;
    positions=Array.from({length:161},(_,i)=>point(solution.at(solution.end*i/160)));
    setPoints(guide,positions);setPoints(traced,positions);
    if(reference){setPoints(comparison,Array.from({length:121},(_,i)=>point(reference.at(reference.end*i/120))));comparison.visible=true}else comparison.visible=false;
    landing.position.set(firstRange,.009,0);landing.visible=solution.end>0;
    const reach=Math.max(2.7,Math.min(70,height+range));
    key.position.set(-2+range*.28,height+reach*1.2+2,2.8+reach*.6);key.target.position.set(-.5+range*.3,height*.5,0);
    Object.assign(key.shadow.camera,{left:-reach,right:reach,top:reach,bottom:-reach,near:.05,far:reach*5+20});key.shadow.camera.updateProjectionMatrix();
    fit();
  }
  function pose(s,t,duration) {
    slider.position.x=s.x;slider.position.y=s.y-rigHeight;
    const available=1.62*longitudinal-.1325;coil.scale.x=Math.max(.025,(available+Math.min(0,s.x))/springRest);
    traced.geometry.setDrawRange(0,Math.max(1,1+Math.floor(160*(duration?t/duration:0))));
    const v=new THREE.Vector3(s.vx||0,s.vy||0,0); arrow.visible=v.length()>.04;
    if(arrow.visible){const length=Math.min(.52,Math.max(.13,v.length()*.065));arrow.position.set(s.x,s.y+.23,.01);arrow.setDirection(v.normalize());arrow.setLength(length,length*.24,length*.13)}
    invalidate();
  }
  function setView(mode){view=mode;fit(true)}
  function lost(e){e.preventDefault();dead=true;cancelAnimationFrame(pending);onLost()}
  canvas.addEventListener('webglcontextlost',lost,{once:true});
  return {updatePath,pose,setView,resize,dispose(){
    dead=true;cancelAnimationFrame(pending);observer.disconnect();orbit.dispose();
    canvas.removeEventListener('webglcontextlost',lost);env.dispose();
    scene.traverse(n=>{n.geometry?.dispose();if(n.material){for(const m of [].concat(n.material))m.dispose()}});gl.dispose();
  }};
}
