const test = require("node:test");
const assert = require("node:assert/strict");
const { game } = require("./game-harness.cjs");

function rows(low, high) {
  return Array.from({ length: high - low + 1 }, (_, offset) => {
    const id = (low + offset) * 3;
    return { id, message: "事件 " + id, event_type: id % 2 ? "story" : "warning",
      detail: { action: "rest.start", hp_restored: 3, injuries_after: 1, time_of_day: "day" } };
  });
}

test("D01 · 翻页和多标签增量交错，重复响应、筛选与机制明细不重复", () => {
  const { mergeLogPage, renderLogs, state, els } = game("mergeLogPage, renderLogs");
  mergeLogPage({ logs: rows(6, 105), next_log_cursor: 315, previous_log_cursor: 18 }, "latest");
  renderLogs();
  assert.equal(els.log.children.length, 100);
  assert.equal(els.earlier.hidden, false);
  const batch = { logs: rows(106, 108), next_log_cursor: 324 };
  mergeLogPage(batch, "after");
  mergeLogPage({ logs: rows(1, 5), next_log_cursor: 15 }, "before");
  mergeLogPage(batch, "after");
  assert.equal(state.nextLogCursor, 324);
  assert.equal(state.earlierCursor, null);
  els.filter.value = "warning";
  els.filter.listeners.change();
  els.detail.click();
  assert.equal(els.log.children.length, 54);
  assert.ok(els.log.children.every((entry) => entry.innerHTML.includes("恢复 3 点生命")));
  els.filter.value = "all";
  els.filter.listeners.change();
  assert.deepEqual(els.log.children.map((entry) => entry.dataset.logId), rows(1, 108).map(({ id }) => id));
});

test("D01 · 首屏走最新页，连续增量同步直到无后页", async () => {
  const queries = [];
  const state = { version: 1, character: { level: 1 }, hp: {}, location: { id: "camp" }, guide: {
    quests: [], services: {}, notice: null,
  } };
  const pages = [
    { logs: rows(6, 105), next_log_cursor: 315, previous_log_cursor: 18 },
    { logs: rows(106, 205), next_log_cursor: 615, has_newer_logs: true },
    { logs: rows(206, 209), next_log_cursor: 627 },
  ];
  const fetch = async (path) => {
    queries.push(new URL(path, "https://example.invalid").searchParams);
    return { ok: true, json: async () => ({ ...pages.shift(), state }) };
  };
  const api = game("syncServerState", { fetch });
  api.els.placeholder.hidden = true;
  await api.syncServerState({ replaceLogs: true });
  await api.syncServerState();
  assert.equal(queries[0].get("log_latest"), "1");
  assert.equal(queries[1].get("log_after"), "315");
  assert.equal(queries[2].get("log_after"), "615");
  assert.equal(api.state.logs.length, 204);
  assert.equal(api.state.earlierCursor, 18);
  assert.equal(api.state.nextLogCursor, 627);
});
