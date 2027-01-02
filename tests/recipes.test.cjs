const test = require("node:test");
const assert = require("node:assert/strict");
const { game } = require("./game-harness.cjs");

test("D02 · 材料只计可用背包数量，银行与保留单列，足量不显示补料链接", () => {
  const { ingredientPreview } = game("ingredientPreview");
  const source = { feature: "bank", label: "从银行取回" };
  const item = {name: "蓝芦", quantity: 2, available: 1, bank: 2, reserved: 1, sources: [source]};
  const [short, ready] = ingredientPreview([item, { ...item, available: 2 }]);
  assert.equal(short.shortage, 1n);
  assert.match(short.text, /背包可用 1\/2 · 银行 2 · 保留 1 · 还缺 1/);
  assert.equal(short.sources[0].feature, "bank");
  assert.equal(ready.sources.length, 0);
  assert.match(ready.text, /已备齐/);
});
