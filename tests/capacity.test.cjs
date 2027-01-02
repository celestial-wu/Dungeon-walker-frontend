const test = require("node:test");
const assert = require("node:assert/strict");
const { game, Element } = require("./game-harness.cjs");

test("D03 · 已满格数、负重和可操作数量分开，待领记录保留整数精度", () => {
  const { renderCapacity, availableQuantity, pendingRewardLabel } =
    game("renderCapacity, availableQuantity, pendingRewardLabel");
  const node = new Element();
  renderCapacity(node, { total_stacks: 8, capacity: { max_stacks: 8, weight: 99, max_weight: 120 } });
  assert.equal(node.children[0].className, "capacity-warning");
  assert.match(node.children[1].textContent, /99 \/ 120/);
  assert.equal(availableQuantity({ quantity: 2, equipped_slot: "armor" }), "1");
  assert.equal(pendingRewardLabel({ name: "旧铜币", quantity_text: "9007199254740993" }), "旧铜币 × 9007199254740993");
});
