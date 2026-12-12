import { test } from "node:test";
import assert from "node:assert/strict";
import { compareMonty, nextMontySeed, replayMonty } from "../labs/monty.mjs";
import { conceptLab } from "./concept-lab.mjs";

test("a new Monty Hall lesson does not choose the first door on behalf of the learner", () => {
  const lesson = conceptLab("三门问题，主持人开了一扇门，换不换？能模拟多轮对照胜率吗？");
  assert.equal(lesson.kind, "monty");
  assert.equal(lesson.defaults.chosen, -1);
  assert.equal(lesson.defaults.stage, 0);
  assert.deepEqual(lesson.input, { doors: 3, opened: 1 });
});

test("saved rounds replay and consecutive playable rounds do not lock the prize to one door", () => {
  // Incrementing an LCG seed by 1 originally produced 9,989 repeats here.
  for (const doors of [3, 4, 12]) {
    let seed = 10000,
      previous = -1,
      repeats = 0;
    const counts = Array(doors).fill(0);
    for (let i = 0; i <= 10000; i++) {
      const chosen = i % doors;
      const round = replayMonty(doors, chosen, seed);
      counts[round.prize]++;
      if (previous === round.prize) repeats++;
      previous = round.prize;
      assert.ok(!round.opened.includes(round.prize) && !round.opened.includes(chosen));
      assert.notEqual(round.alternate, chosen);
      if (i % 200 === 0) assert.deepEqual(replayMonty(doors, chosen, seed), round);
      seed = nextMontySeed(seed);
    }
    assert.ok(Math.abs(repeats / 10000 - 1 / doors) < 0.025);
    assert.ok(counts.every((n) => Math.abs(n / 10001 - 1 / doors) < 0.025));
  }
});

test("paired simulations use the full number of trials for each policy, even when both lose", () => {
  for (const [doors, opened] of [
    [3, 1],
    [4, 1],
    [5, 2],
    [12, 10],
  ]) {
    const trials = 10000;
    const result = compareMonty(doors, 1, trials, 34523, opened);
    assert.deepEqual(compareMonty(doors, 1, trials, 34523, opened), result);
    assert.equal(result.stayRate, (100 * result.stayWins) / trials);
    assert.equal(result.switchRate, (100 * result.switchWins) / trials);
    const totalWins = result.switchWins + result.stayWins;
    if (opened === doors - 2) assert.equal(totalWins, trials);
    else assert.ok(totalWins < trials);
    assert.ok(Math.abs(result.stayRate - 100 / doors) < 2);
    assert.ok(Math.abs(result.switchRate - (100 * (doors - 1)) / doors / (doors - 1 - opened)) < 2);
  }
});
