// Steady-state DC. The view embeds this pure function so sliding a control needs no network request.
export function solveCircuitNetwork(parameters, points, network) {
  if (!network) throw Error("请提供电源两端、各接点和元件的连接表。交叉导线是否相连会改变计算结果。");
  const {voltage, internalResistance = 0, ratio = 1, closed = 1} = parameters;
  const {nodes, branches, positive, negative, variable, switchId, probe} = network;
  const ids = new Set(nodes.map(n => n.id));
  const names = new Set(branches.map(b => b.id));
  if (ids.size !== nodes.length || names.size !== branches.length) throw Error("节点和支路各自需要唯一名称。");
  if (!ids.has(positive) || !ids.has(negative) || positive === negative) throw Error("请标明两个不同的电源接点。");
  if (probe && !names.has(probe)) throw Error("请选取连接表中存在的观测支路。");
  if (variable && !branches.some(b => b.id === variable && ["resistor","rheostat"].includes(b.kind)))
    throw Error("请选择一个已连接的电阻或变阻器作为滑片支路。");
  if (switchId && !branches.some(b => b.id === switchId && b.kind === "switch"))
    throw Error("请指明画面上要拨动的开关。");
  const representative = new Map(nodes.map(n => [n.id, n.id]));
  function net(id) {
    while (representative.get(id) !== id) id = representative.get(id);
    return id;
  }
  const components = branches.map(branch => {
    if (!ids.has(branch.from) || !ids.has(branch.to) || branch.from === branch.to)
      throw Error("请核对 "+branch.id+" 的两个接点。");
    const {kind, id} = branch;
    if (!["wire","switch","resistor","rheostat","ammeter","voltmeter","capacitor"].includes(kind))
      throw Error("该连接表仅支持导线、开关、电阻、滑动变阻器、电表及稳态电容。");
    if (kind === "capacitor" && !(branch.capacitance > 0)) throw Error("请给出 "+id+" 的电容（F）。");
    if (kind === "switch" && id !== switchId && typeof branch.closed !== "boolean")
      throw Error("请确认开关 "+id+" 是接通还是断开。");
    const open = kind === "capacitor" || kind==="voltmeter" && branch.resistance===undefined ||
      (kind === "switch" && !(id === switchId ? closed : branch.closed));
    const wire = kind === "wire" || kind === "switch" && !open;
    if (wire) representative.set(net(branch.to),net(branch.from));
    let resistance = branch.resistance ?? (kind==="ammeter" ? 0 : undefined);
    if (!open && !wire) {
      const min = ["ammeter","rheostat"].includes(kind) ? 0 : 1e-9;
      if (!Number.isFinite(resistance) || resistance < min) throw Error("请确认 "+id+" 的电阻或仪表内阻（Ω）。");
      if (id === variable) resistance *= ratio;
    }
    return {...branch, open, wire, resistance};
  });
  const ground = net(negative), terminal=net(positive);
  if (terminal === ground && internalResistance === 0) throw Error("理想电源两端被导线短接，请核对接点或给出实际电源内阻。");
  const active = components.filter(c => !c.open && !c.wire);
  const adjacent = new Map([...ids].map(id=>[net(id),new Set()]));
  for (const c of active) {
    const a=net(c.from), b=net(c.to);
    adjacent.get(a).add(b); adjacent.get(b).add(a);
  }
  // A floating component has a common unknown absolute potential and no driving source.
  const anchored=new Set([ground,terminal]), queue=[...anchored];
  while (queue.length) {
    for (const neighbour of adjacent.get(queue.pop())) {
      if (!anchored.has(neighbour)) { anchored.add(neighbour); queue.push(neighbour); }
    }
  }
  const known=new Map([[ground,0]]);
  if (internalResistance===0) known.set(terminal,voltage);
  const unknown=new Map([...anchored].filter(id=>!known.has(id)).map((id,i)=>[id,i]));
  const ideal=active.filter(c=>c.resistance===0 && anchored.has(net(c.from)));
  const size=unknown.size+ideal.length;
  const a=Array.from({length:size},()=>Array(size+1).fill(0));
  function addConductance(first, second, conductance) {
    for (const [u,v] of [[first,second],[second,first]]) {
      const row=unknown.get(u);
      if (row===undefined) continue;
      a[row][row]+=conductance;
      if (unknown.has(v)) a[row][unknown.get(v)]-=conductance;
      else a[row][size]+=conductance*known.get(v);
    }
  }
  for (const c of active) {
    if (c.resistance>0 && anchored.has(net(c.from))) addConductance(net(c.from),net(c.to),1/c.resistance);
  }
  if (internalResistance>0 && terminal !== ground) {
    // A unique internal Thevenin source node is safe from collision with user labels.
    const battery=Symbol("internal source"); known.set(battery,voltage);
    addConductance(terminal,battery,1/internalResistance);
  }
  for (let i=0;i<ideal.length;i++) {
    const branch=ideal[i], row=unknown.size+i;
    for (const [label,sign] of [[branch.from,1],[branch.to,-1]]) {
      const id=net(label);
      if (unknown.has(id)) {
        a[unknown.get(id)][row]+=sign;
        a[row][unknown.get(id)]+=sign;
      } else a[row][size]-=sign*known.get(id);
    }
  }
  // Scaled partial pivoting: a 10 Mohm voltmeter and a milliohm shunt can coexist.
  const scales=a.map(row=>Math.max(0,...row.slice(0,size).map(Math.abs)));
  for (let col=0;col<size;col++) {
    let pivot=col, largest=0;
    for (let row=col;row<size;row++) {
      const relative=scales[row]===0?0:Math.abs(a[row][col])/scales[row];
      if(relative>largest){largest=relative;pivot=row;}
    }
    if(largest<1e-13) throw Error("存在理想短路、电流不能唯一分配或电阻尺度不可分辨。请核对导线与电表内阻。");
    [a[col],a[pivot]]=[a[pivot],a[col]];
    [scales[col],scales[pivot]]=[scales[pivot],scales[col]];
    for(let row=col+1;row<size;row++) {
      const weight=a[row][col]/a[col][col];
      if(!weight) continue;
      for(let j=col+1;j<=size;j++) a[row][j]-=weight*a[col][j];
    }
  }
  const answer=Array(size).fill(0);
  for(let row=size-1;row>=0;row--) {
    let rhs=a[row][size];
    for(let j=row+1;j<size;j++) rhs-=a[row][j]*answer[j];
    answer[row]=rhs/a[row][row];
  }
  if(answer.some(v=>!Number.isFinite(v))) throw Error("电路参数超出可计算范围，请检查单位。");
  function potential(id) {
    if(known.has(id)) return known.get(id);
    return unknown.has(id)?answer[unknown.get(id)]:null;
  }
  const branchData=components.map(c=>{
    const u=net(c.from),v=net(c.to),vu=potential(u),vv=potential(v);
    let drop=vu===null||vv===null?null:vu-vv;
    if(u===v || !c.open && vu===null && vv===null) drop=0;
    let current=null;
    if(c.open) current=0;
    else if(!c.wire) {
      if(vu===null && vv===null) current=0;
      else current=c.resistance===0?answer[unknown.size+ideal.indexOf(c)]:drop/c.resistance;
    }
    return {id:c.id,kind:c.kind,from:c.from,to:c.to,voltage:drop,current,
      resistance:c.wire?0:c.open?null:c.resistance,open:c.open,power:current===null||drop===null?null:drop*current,
      ...(c.kind==="capacitor"?{charge:drop===null?null:c.capacitance*drop}:{})};
  });
  const terminalVoltage=potential(terminal);
  const totalCurrent=internalResistance>0?(voltage-terminalVoltage)/internalResistance:
    branchData.reduce((sum,b)=>sum+(b.current??0)*((net(b.from)===terminal?1:0)-(net(b.to)===terminal?1:0)),0);
  const selected=branchData.find(b=>b.id===probe) ?? branchData.find(b=>b.kind==="resistor") ?? branchData[0];
  const loadPower=branchData.reduce((sum,b)=>sum+(b.power??0),0);
  const topology={nodes:nodes.map(n=>({...n,potential:potential(net(n.id))})),branches:branchData,positive,negative,
    probe:selected.id,variable,switchId};
  const readings={terminalVoltage,totalCurrent,loadPower,sourceLoss:internalResistance*totalCurrent**2,
    probeVoltage:selected.voltage,probeCurrent:selected.current};
  const observables={...readings,powerResidual:voltage*totalCurrent-loadPower-readings.sourceLoss};
  return {end:0,at(){return readings;},topology,observables};
}

export const circuitNetworkModel={
  title:"可接线的直流电路",
  assumption:"按连接表求稳态直流。各支路按起点到终点取正方向，未标内阻的电表按理想电表处理。",
  fields:{
    voltage:{label:"电源电动势",unit:"V",min:0,max:1000},
    internalResistance:{label:"电源内阻",unit:"Ω",min:0,max:1e6,defaultValue:0},
    ratio:{label:"滑片有效电阻比例",unit:"",min:0,max:1,defaultValue:1},
    closed:{label:"主开关",unit:"",min:0,max:1,defaultValue:1,values:[0,1]},
  },
  metrics:Object.fromEntries(Object.entries({
    terminalVoltage:["电源端电压","V"],totalCurrent:["电源总电流","A"],loadPower:["负载功率","W"],
    sourceLoss:["电源内耗功率","W"],probeVoltage:["观测支路电压","V"],probeCurrent:["观测支路电流","A"],
  }).map(([key,[label,unit]])=>[key,{label,unit}])),
  solve:solveCircuitNetwork,
};
