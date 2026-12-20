// Use the same stored breakdown in draft, creation result and account views.
window.calculationDetails = function calculationDetails(stats) {
  "use strict";
  const trace = stats.calculation_trace;
  const details = document.createElement("details");
  details.className = "calculation-details";
  const summary = document.createElement("summary");
  summary.textContent = "计算明细";
  details.append(summary);
  const signed = (n) => n >= 0 ? "+" + n : String(n);
  const entries = [
    ["生命值", trace.hit_points, stats.hit_points.maximum],
    ["护甲等级", trace.armor_class, stats.armor_class],
    ["先攻", trace.initiative, signed(stats.initiative)],
    ["被动察觉", trace.passive_perception, stats.passive_perception],
    ["速度", stats.species?.size && trace.speed, stats.speed + " 尺"],
    ...Object.entries(trace.skills || {}).map(([id, skill]) => [skill.name, skill.formula, signed(stats.skills[id])]),
  ];
  for (const [label, formula, result] of entries) {
    if (!formula) continue;
    const row = document.createElement("div");
    row.className = "calculation-row";
    const title = document.createElement("strong");
    title.textContent = label + "  " + result;
    const text = document.createElement("span");
    text.textContent = formula;
    row.append(title, text);
    details.append(row);
  }
  return details;
};
