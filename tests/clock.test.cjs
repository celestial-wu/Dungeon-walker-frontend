const test = require("node:test");
const assert = require("node:assert/strict");
const { game } = require("./game-harness.cjs");

test("D04 · 倒计时按同步后的时长递减，向上取整，提交只有轮次与版本", () => {
  const api = game("planText, remainingSeconds, busyRun, runKeys, renderStatus");
  const run = { run_id: "one", status: "waiting", round_no: 1, round_limit: 2, run_version: 1,
    duration_seconds: 15, due_at: 17000 };
  api.state.adventure = { server_time_ms: 2000, run, offline_rounds: 3 };
  api.ready();
  assert.equal(api.busyRun(), true);
  assert.equal(api.remainingSeconds(run, 14999), 1);
  assert.equal(api.remainingSeconds(run, 15000), 0);
  assert.equal(api.remainingSeconds(run, 99999), 0);
  assert.deepEqual(Object.keys(api.runKeys(run)).sort(), ["round_no", "run_id", "run_version"]);
  assert.match(api.planText(15, 1), /不自动续做/);
  assert.match(api.planText(15, 5), /连续 5 次.*75 秒.*3 轮/);
  api.renderStatus();
  assert.equal(api.els.stop.disabled, false);
  assert.equal(api.els.start.disabled, true);
  run.status = "stopped";
  api.renderStatus();
  assert.equal(api.els.status.hidden, true);
});
