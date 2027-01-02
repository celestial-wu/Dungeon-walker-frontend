const test = require("node:test");
const assert = require("node:assert/strict");
const { game } = require("./game-harness.cjs");

test("D05 · 目标锁定、首次解锁、重复收益与经停路线", () => {
  const { siteDescription, routeDescription } = game("siteDescription, routeDescription");
  const site = { name: "浅滩灯桩", minimum_level: 1, discovered: true, risk: "中",
    progress: 50, step: 50, drops: ["蓝芦"], unlocks: ["旧渡台"] };
  assert.match(siteDescription(site), /50%.*蓝芦.*解锁旧渡台/);
  assert.match(siteDescription({ ...site, progress: 100, unlocks: [] }), /可重复探索/);
  assert.match(siteDescription({ discovered: false, name: "旧渡台", reason: "完成灯桩" }), /未发现.*完成灯桩/);
  assert.match(routeDescription({ via: [{ name: "河谷" }], free_return: true }), /经停河谷.*免费回营/);
});
