// Each check uses live measurements, including after the learner changes the setup.
export function challengeFor(scene) {
  switch (scene.kind) {
    case "pendulum":
      return {
        prompt:"让两只摆球的周期相同。",
        check:(_, m) => Math.abs(m.ratio - 1) < 1e-7,
        hint:"比较两条曲线的峰间距，再调整绳长。",
        result:"两根绳子等长，周期相同，两条曲线重合。"
      };
    case "interference":
      return {
        prompt:"把探针 P 处的合振幅调到 0.05 "+(scene.input?.amplitudeUnit??"A")+" 以下，两源都保持振动。",
        check:(s,m) => (s.ampLeft??1)>0 && (s.ampRight??1)>0 && m.amplitude < .05,
        hint:"比较两列波的振幅，再试着让它们在这里相差半个周期。",
        result:"这个位置的合振幅接近零。"
      };
    case "sky":
      return {
        prompt:"保留一半以上的直射红光，同时让直射蓝光低于 20%。",
        check:(_,m) => m.blue < 20 && m.red > 50,
        hint:"让太阳靠近地平线，看看哪种光下降得更快。",
        result:"光程增加时，短波蓝光更容易被散射。"
      };
    case "breeze":
      if (scene.input?.observations) return null;
      return {
        prompt:"让近地面的风从陆地吹向海面。",
        check:(_,m) => m.difference < -.25,
        hint:"找一个海面比陆地暖的时刻。",
        result:"暖空气在海面上升，近地面吹陆风。"
      };
    case "curve":
      if (!scene.input.decay) return null;
      return {
        prompt:"把时间调到剩余母核质量约为初始量的四分之一。",
        check:(s,m) => Math.abs(m.ordinate/s.amount - .25) < .005,
        hint:"想一想，连续减半几次能得到四分之一？",
        result:"两次减半对应两个半衰期。"
      };
    case "attention":
      return {
        prompt:"把一个词的权重调到 95% 以上。",
        check:(_,m) => m.peak > 95,
        hint:"提高一个词的匹配分数，再试着降低温度。",
        result:"温度越低，原来的分数差距对权重影响越大。"
      };
    default:
      return null;
  }
}
