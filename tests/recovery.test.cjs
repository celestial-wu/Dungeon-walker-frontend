const test = require("node:test");
const assert = require("node:assert/strict");
const { game } = require("./game-harness.cjs");

test("D06 · 严格低于阈值、自动休整开关与休息预览", () => {
  const { els, recoveryPlan, restText, needsEscort, state } = game("recoveryPlan, restText, needsEscort");
  assert.match(recoveryPlan(), /不自动休整/);
  els.threshold.value = "50";
  els.autoRest.checked = true;
  assert.match(recoveryPlan(), /低于 50%.*免费回营休整 1 次/);
  state.currentLocationId = "river";
  state.character.injuries = 3;
  assert.equal(needsEscort(), true);
  assert.match(restText({ hp_before: 5, hp_after: 12, injuries_before: 2, injuries_after: 1,
    refresh: [{ name: "野外急救" }], effects: [], cost_copper: 0 }), /生命 5 → 12.*伤势 2 → 1.*免费.*野外急救/);
});
