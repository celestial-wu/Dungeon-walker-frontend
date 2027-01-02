const test = require("node:test");
const assert = require("node:assert/strict");
const { game, Element } = require("./game-harness.cjs");

test("D07 · 战斗期间锁住其他动作，允许继续战斗，胜利后可打开战报", () => {
  const api = game("renderGuide, renderStatus, readOnlyBag, updateNavigation, renderExplorationOptions");
  api.ready();
  const { state, els } = api;
  state.guide = { services: {}, quests: [] };
  state.currentLocationId = "river";
  state.activeBattleId = "3";
  state.adventure = { max_rounds: 10, run: { name: "旧渡台", status: "battle" }, sites: [{
    site_id: "old-ferry", discovered: true, encounter: "礁背蟹", available: true, name: "旧渡台",
    step: 100, progress: 0, drops: ["银质碎片"], unlocks: [], duration_seconds: 30,
  }] };
  els.buttons = ["bag", "home", "tactics", "travel", "rest", "explore"].map((feature) => {
    const button = new Element();
    button.dataset.feature = feature;
    return button;
  });
  api.renderExplorationOptions();
  api.renderGuide();
  api.renderStatus();
  api.updateNavigation();
  assert.equal(els.rounds.children.length, 1);
  assert.match(els.preview.textContent, /首战礁背蟹/);
  assert.equal(els.start.disabled, true);
  assert.equal(api.readOnlyBag(), true);
  assert.deepEqual(els.buttons.map(b => b.disabled), [false, false, false, true, true, true]);
  assert.ok(els.guide.children.some(n => n.textContent === "继续战斗"));
  state.activeBattleId = null;
  state.adventure.run = { status: "completed", stop_reason: "limit" };
  state.logs = [{ detail: { battle_id: "3" }, message: "胜利" }];
  api.renderGuide();
  assert.ok(els.guide.children.some(n => n.textContent === "查看战报"));
  assert.equal(api.readOnlyBag(), false);
});

test("D07 · 战斗操作显示来源、策略、用物限制与回合依据", () => {
  const { battleControls, battleDetail } = game("battleControls, battleDetail");
  const battle = { source: { kind: "explore", name: "旧渡台", round_no: 1 }, turn: "player",
    supplies: { available: 0, reason: "背包没有可用敷料" },
    next_decision: { message: "均衡自动 · 跳过使用蓝芦敷料" } };
  const html = battleControls(battle);
  assert.match(html, /旧渡台 · 探索第 1 轮/);
  assert.match(html, /均衡自动 · 跳过/);
  assert.match(html, /data-turn="use"[^>]+disabled/);
  assert.equal((html.match(/data-turn=/g) || []).length, 4);
  battle.supplies = { available: 1, reason: "", heal_hp: 3 };
  assert.doesNotMatch(battleControls(battle), /disabled/);
  assert.match(battleControls(battle), /恢复 3 HP/);
  const detail = battleDetail({ message: "低于一半，消耗 1 份敷料", strikes: [
    { actor: "npc", target: "player", die: 1, attack_bonus: 2, total: 3, armor_class: 12, hit: false }
  ] }, { npc: { name: "礁背蟹" }, player: { name: "冒险者" } });
  assert.match(detail, /低于一半.*消耗 1 份敷料.*礁背蟹攻击冒险者.*未命中/);
});
