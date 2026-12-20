import test from "node:test";
import assert from "node:assert/strict";
import { solarRoofLesson } from "./solar-roof.mjs";
import { solarRoofModel } from "../labs/solar-roof.mjs";
const q =
  "北纬30°的校园，冬至日南侧教学楼比光伏屋顶高14米，两楼间距17米。能不能拖动时间看阴影扫过屋顶，算全天发电、余电和购电量？配30千瓦时储能，晚自习还需要买电吗？";
const lesson = solarRoofLesson(q);
const model = (patch) => solarRoofModel({ ...lesson.defaults, ...patch });
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + " ≠ " + b);
test("剖面用太阳向南分量，春分在日出日落之间影长恒定", () => {
  for (const hour of [7, 10, 12, 17]) {
    const { now } = model({ season: 1, hour });
    close(now.shadow, 14 / Math.sqrt(3));
  }
  close(model({ season: 2, latitude: 12, hour: 12 }).now.shadow, 0);
  close(model({ hour: 12 }).now.shadow, 14 * Math.tan((53.44 * Math.PI) / 180));
  close(model({ hour: 0 }).now.power, 0);
});
test("全天能量守恒，储能没有改变发电量", () => {
  for (const season of [0, 1, 2])
    for (const gap of [1, 17, 40])
      for (const capacity of [0, 10, 30, 100]) {
        const {
          consumption,
          end,
          series,
          readings: r,
        } = model({ season, gap, capacity });
        close(consumption, 86);
        close(r.production + r.purchased, consumption + r.spill + end);
        close(
          r.production + r.loss,
          model({ season, height: 0 }).readings.production,
        );
        assert.ok(series.every((a) => a.store >= 0 && a.store <= capacity));
        assert.ok(r.evening <= 16 + 1e-8);
      }
});
test("追问调整楼间距，拒绝未识别参数", () => {
  assert.equal(lesson.kind, "solarRoof");
  assert.match(lesson.opening, /5.1 kWh/);
  const next = solarRoofLesson("楼间距改为15米呢？", lesson);
  assert.equal(next.defaults.gap, 15);
  close(solarRoofModel(next.defaults).readings.evening, 16);
  for (const extra of ["板面积250平方米", "南纬", "考虑逆变损耗", "倾斜安装"])
    assert.equal(solarRoofLesson(q + extra), null);
});
