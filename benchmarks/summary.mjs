function timings(rows,field){
  const times=rows.map(r=>r[field]).filter(Number.isFinite).sort((a,b)=>a-b);
  const quantile=q=>times[Math.ceil(q*times.length)-1]??null;
  return {n:times.length,p50:quantile(.5),p95:quantile(.95)};
}

export function summary(rows) {
  if(!rows.length)return null;
  const done=rows.filter(r=>r.outcome==="done");
  const visual=rows.filter(r=>r.visual);
  const hasCanvas=r=>Boolean(r.titles?.length);
  const prompts = new Map(), completed = new Map();
  for (const r of rows) {
    if (!r.id || !r.style) continue;
    if (!prompts.has(r.id)) prompts.set(r.id, new Set());
    prompts.get(r.id).add(r.style);
    if (r.outcome !== "done") continue;
    if (!completed.has(r.id)) completed.set(r.id, new Set());
    completed.get(r.id).add(r.style);
  }
  return {
    n:rows.length,
    problems:prompts.size, anyStyleDone:completed.size,
    allThreeTried:[...prompts.values()].filter(s => s.size===3).length,
    allThreeDone:[...completed.values()].filter(s => s.size===3).length,
    styles:Object.fromEntries(Object.entries(Object.groupBy(rows,r=>r.style)).map(([style,items])=>[
      style,{n:items.length,done:items.filter(r=>r.outcome==="done").length},
    ])),
    unsuccessfulWallMs:timings(rows.filter(r=>r.outcome!=="done"),"wallMs"),
    outcomes:Object.fromEntries(Object.entries(Object.groupBy(rows,r=>r.outcome)).map(([k,v])=>[k,v.length])),
    figureRequested:visual.length,figureReturned:visual.filter(hasCanvas).length,
    textRequested:rows.length-visual.length,unexpectedFigure:rows.filter(r=>!r.visual&&hasCanvas(r)).length,
    memoryUsed:done.filter(r=>r.recalled>0).length,
    doneLatencyMs:{first:timings(done,"firstMs"),canvas:timings(done,"canvasMs"),total:timings(done,"totalMs")},
    atCompletionOnly:{text:done.filter(r=>r.textAtEnd).length,canvas:done.filter(r=>r.canvasAtEnd).length},
  };
}
