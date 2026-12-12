import React, { useEffect, useRef } from "react";
import { ArrowUpRight } from "lucide-react";

// These prompts go through the normal composer, including any edits the learner makes.
const topics = [
  { title: "面积为什么有正负？", prompt: "用矩形演示定积分，f(x)=x²−4，在 [-3,3] 上正负面积各是多少？净面积和总面积一样吗？", draw: integral },
  { title: "摆长怎样影响周期？", prompt: "从同一小角度释放两个单摆，摆长分别是 1 m 和 4 m。能让我拖动摆球，比较它们的周期吗？", draw: pendulum },
  { title: "两列波如何相消？", prompt: "两列波的干涉怎么发生？我想改变相位差，看看哪里加强、哪里相消。", draw: interference },
];

function stroke(ctx, points, color, width = 1.6) {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function integral(ctx, t) {
  const y = x => 36 - .035 * (x - 38) ** 2;
  const width = 60 / (10 + Math.floor(4 * (1 - Math.cos(t))));
  for (let x = 8; x < 67.99; x += width) {
    const v = y(x + width / 2);
    ctx.fillStyle = v < 22 ? "#62b5a7" : "#f4b28b";
    ctx.fillRect(x, 22, width - .8, v - 22);
  }
  stroke(ctx, [[2,22],[74,22]], "#86a5a0", 1);
  stroke(ctx, Array.from({length:61}, (_,i) => [8+i, y(8+i)]), "#147665");
}
function pendulum(ctx, t) {
  for (const [x, r, color] of [[22,19,"#197b71"], [51,32,"#517abb"]]) {
    const angle = Math.cos(t * 6 / Math.sqrt(r) + x) * .48;
    const ball = [x + r * Math.sin(angle), 5 + r * Math.cos(angle)];
    stroke(ctx, [[x,5], ball], color, 1.3);
    ctx.beginPath();
    ctx.arc(...ball, 5.5, 0, Math.PI * 2);
    const surface = ctx.createRadialGradient(ball[0]-2, ball[1]-2, 0, ...ball, 6);
    surface.addColorStop(0, "#fcfeff");
    surface.addColorStop(1, color);
    ctx.fillStyle = surface;
    ctx.fill();
  }
  stroke(ctx, [[9,5],[67,5]], "#668f96", 2);
}
function interference(ctx, t) {
  for (let i = 0; i < 7; i++) {
    stroke(ctx, Array.from({ length: 71 }, (_,x) => [x+3, 23 + 15 * Math.sin(x / 8 + t + i * .38) * Math.sin(x / 70 * Math.PI)]),
      i < 3 ? "#408fca88" : "#138875a0", 1.3);
  }
}

function Sketch({ draw }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const button = canvas.parentElement;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(3, 0, 0, 3, 0, 0);
    let frame;
    function paint(t) {
      ctx.clearRect(0, 0, 76, 46);
      draw(ctx, t);
    }
    function start() {
      if (document.documentElement.dataset.reduceMotion === "true" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const since = performance.now();
      function tick(now) {
        paint((now - since) / 460);
        frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    }
    function stop() {
      cancelAnimationFrame(frame);
      paint(0);
    }
    paint(0);
    button.addEventListener("pointerenter", start);
    button.addEventListener("pointerleave", stop);
    return () => {
      cancelAnimationFrame(frame);
      button.removeEventListener("pointerenter", start);
      button.removeEventListener("pointerleave", stop);
    };
  }, [draw]);
  return <canvas width={228} height={138} aria-hidden="true" ref={ref}/>;
}

export default function ExplorePrompts({ choose, hidden }) {
  return (
    <div className="explore-prompts" aria-label="试试这些问题" aria-hidden={hidden} inert={hidden}>
      {topics.map(({title,prompt,draw}) => <button key={title} type="button" onClick={() => choose(prompt)} title={prompt}>
        <Sketch draw={draw} />
        <span>{title}</span>
        <ArrowUpRight size={14} />
      </button>)}
    </div>
  );
}
