import { same, result, fail, positive } from "./experiment-rules.mjs";

export function binaryCheck(p, m) {
  const {massA:a, massB:b, separation:d, phase, inclination, resolution} = p;
  if (![a,b,d,resolution].every(positive) || !(inclination>=0 && inclination<=90 && phase>=0 && phase<=360))
    fail("orbit", "请核对质量、轨道间距、相位与倾角。");
  same("质心", a*m.radiusA, b*m.radiusB);
  same("星间距", m.radiusA+m.radiusB, d);
  same("周期", (m.period/365.25)**2*(a+b), d**3);
  same("相位对应时间", m.elapsed*360, phase*m.period);
  same("视向动量", a*m.velocityA, -b*m.velocityB);
  const sinI = Math.sin(inclination*Math.PI/180);
  const speed = 2*Math.PI*d*149597870.7/(m.period*86400);
  same("轨道投影", m.velocityA-m.velocityB, speed*sinI*Math.cos(phase*Math.PI/180), speed);
  same("投影质量", m.projectedMass, (a+b)*sinI**3);
  same("谱线间距", m.splitting, Math.abs(m.velocityA-m.velocityB)*656.28/299792.458);
  same("分辨本领", m.threshold*resolution, 656.28);
  return result("圆轨道双星 · 低速近似", "质心与周期", "速度投影与动量", "谱线间距与分辨本领");
}

export function telescopeCheck(p, m) {
  const {objective:F, eyepiece:f, spacing:L, aperture:D, wavelength} = p;
  if (![F,f,D,wavelength].every(positive) || !(L>F && F>f)) fail("optics","请核对双透镜参数。");
  same("镜距",m.spacing,L);
  same("共焦偏移",m.error+F+f,L);
  same("角放大率",m.power*f,-F);
  same("物镜焦比",m.ratio*D,F);
  const radians=m.limit*Math.PI/(180*3600);
  same("衍射角",radians*D*1e6,1.22*wavelength);
  same("月面尺度",m.lunar,384400*radians);
  return result("开普勒望远镜 · 近轴模型","共焦与倍率","瑞利判据与月面尺度");
}

export function roofCheck(p, m) {
  // Independent daily load integral: 10 h of classes, 4 h of study, 10 h idle.
  const load=10*6+4*4+10;
  same("全天电量收支", m.production+m.purchased, load+m.spill+m.end);
  if (![m.power,m.production,m.loss,m.purchased,m.spill,m.saved,m.evening,m.end].every(x=>Number.isFinite(x)&&x>=-1e-9)
      || m.saved>p.capacity+1e-8 || m.end>p.capacity+1e-8 || m.evening>Math.min(16,m.purchased)+1e-8)
    fail("storage","请核对电池容量与晚间供电量。");
  if (!p.height) same("无遮阴损失",m.loss,0);
  if (p.hour===12) {
    const angle=(p.latitude-[-23.44,0,23.44][p.season])*Math.PI/180;
    const exposed=Math.min(10,Math.max(0,p.gap+10-p.height*Math.tan(angle)));
    same("正午有效功率",m.power,3.2*exposed*Math.cos(angle));
  }
  return result("水平光伏阵列 · 理想储能","全天电量收支","电池容量与晚间负荷");
}
