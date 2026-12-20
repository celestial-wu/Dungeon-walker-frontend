(() => {
  "use strict";
  const logout = document.getElementById("logout-button");
  const status = document.getElementById("account-status");
  const dialog = document.getElementById("character-dialog");
  const close = document.getElementById("close-character-dialog");
  const content = document.getElementById("character-dialog-content");
  let catalog = {};
  try {
    catalog = JSON.parse(document.getElementById("rule-catalog")?.textContent || "{}");
  } catch (_) {
    catalog = {};
  }

  const abilityNames = {str: "力量", dex: "敏捷", con: "体质", int: "智力", wis: "感知", cha: "魅力"};
  const armorTrainingNames = {light: "轻甲", medium: "中甲", heavy: "重甲"};
  const weaponTrainingNames = {simple: "简易武器", martial: "军用武器"};
  const signed = (value) => Number(value) >= 0 ? "+" + Number(value) : String(Number(value));

  function textElement(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = text == null ? "" : String(text);
    return node;
  }

  function addSection(title, className = "") {
    const section = document.createElement("section");
    section.className = "character-detail-section" + (className ? " " + className : "");
    section.append(textElement("h3", "character-detail-heading", title));
    content.append(section);
    return section;
  }

  function addFactGrid(section, facts) {
    const grid = document.createElement("div");
    grid.className = "character-fact-grid";
    facts.forEach(([label, value]) => {
      const item = document.createElement("div");
      item.className = "character-fact";
      item.append(textElement("span", "character-fact-label", label), textElement("strong", "character-fact-value", value));
      grid.append(item);
    });
    section.append(grid);
  }

  function addList(section, items) {
    const list = document.createElement("ul");
    list.className = "character-detail-list";
    if (items.length) items.forEach((item) => list.append(textElement("li", "", item)));
    else list.append(textElement("li", "character-detail-empty", "暂无"));
    section.append(list);
  }

  function skillName(id) {
    return catalog.skill_names?.[id] || id;
  }

  function renderCharacter(character) {
    const derived = character.derived || {};
    const choices = character.choices || {};
    const snapshot = character.rules_snapshot || {};
    const species = snapshot.species || {};
    const classData = snapshot.class || {};
    const background = snapshot.background || {};
    const speciesStats = derived.species || {};
    const scores = character.final_ability_scores || {};
    content.replaceChildren();

    const header = document.createElement("header");
    header.className = "character-detail-header";
    header.append(textElement("div", "success-icon", "✦"));
    header.append(textElement("h2", "", character.name));
    const sizeName = {small: "小型", medium: "中型", large: "大型"}[speciesStats.size] || speciesStats.size;
    header.append(textElement("p", "muted", ["等级 " + character.level, species.name, speciesStats.lineage_name, sizeName, classData.name, background.name].filter(Boolean).join(" · ")));
    content.append(header);

    const core = addSection("冒险数据", "character-detail-core");
    addFactGrid(core, [
      ["生命值", (derived.hit_points?.current ?? "—") + " / " + (derived.hit_points?.maximum ?? "—")],
      ["护甲等级", derived.armor_class ?? "—"],
      ["先攻", signed(derived.initiative ?? 0)],
      ["速度", (derived.speed ?? speciesStats.speed ?? "—") + " 尺"],
      ["熟练加值", signed(derived.proficiency_bonus ?? 0)],
      ["被动察觉", derived.passive_perception ?? "—"],
    ]);

    const abilities = addSection("属性", "character-detail-abilities");
    addFactGrid(abilities, Object.entries(abilityNames).map(([key, label]) => [label, scores[key] == null ? "—" : scores[key] + "（" + signed(derived.ability_modifiers?.[key] ?? 0) + "）"]));
    addFactGrid(abilities, Object.entries(abilityNames).map(([key, label]) => [label + "豁免", signed(derived.saving_throws?.[key] ?? 0)]));
    const backgroundBoosts = character.base_ability_scores?.boosts || {};
    const boostSummary = Object.entries(abilityNames).filter(([key]) => Number(backgroundBoosts[key]) > 0)
      .map(([key, label]) => label + " +" + backgroundBoosts[key]).join("、") || "无";
    abilities.append(textElement("p", "character-detail-note", "背景属性提升：" + boostSummary));

    const allSkills = catalog.skills ? Object.keys(catalog.skills) : Object.keys(derived.skills || {});
    const proficient = new Set(derived.skill_proficiencies || []);
    const expertise = new Set(derived.expertise_skills || []);
    const skills = addSection("技能", "character-detail-skills");
    const skillGrid = document.createElement("div");
    skillGrid.className = "character-skill-grid";
    allSkills.forEach((id) => {
      const item = document.createElement("div");
      item.className = "character-skill" + (proficient.has(id) ? " proficient" : "");
      const rank = expertise.has(id) ? "专精" : proficient.has(id) ? "熟练" : "";
      item.append(textElement("span", "", skillName(id)), textElement("span", "character-skill-value", signed(derived.skills?.[id] ?? 0) + (rank ? " · " + rank : "")));
      skillGrid.append(item);
    });
    skills.append(skillGrid);

    const languages = (derived.languages || choices.languages || []).map((id) => catalog.languages?.[id] || id);
    const proficiencies = addSection("熟练与语言", "character-detail-proficiencies");
    addFactGrid(proficiencies, [
      ["语言", languages.join("、") || "暂无"],
      ["工具熟练", (derived.tool_proficiencies || []).map((id) => catalog.tools?.[id] || id).join("、") || "暂无"],
      ["护甲训练", (derived.armor_training || []).map((id) => armorTrainingNames[id] || id).join("、") || "无"],
      ["盾牌训练", derived.shield_training ? "已训练" : "未训练"],
      ["武器训练", (derived.weapon_training || []).map((id) => weaponTrainingNames[id] || id).join("、") || "暂无"],
    ]);

    const traits = addSection("族裔与特性");
    (speciesStats.traits || species.traits || []).forEach((name) => {
      const trait = document.createElement("article");
      trait.className = "character-trait";
      trait.append(textElement("strong", "", name), textElement("p", "", species.trait_details?.[name] || ""));
      traits.append(trait);
    });
    const speciesChoices = choices.species || {};
    const speciesFeatId = speciesChoices.origin_feat_id;
    if (speciesFeatId) traits.append(textElement("p", "character-detail-note", "族裔专长：" + (catalog.feats?.[speciesFeatId] || speciesFeatId)));
    if (speciesStats.resistances?.length) traits.append(textElement("p", "character-detail-note", "抗性：" + speciesStats.resistances.join("、")));
    if (speciesStats.darkvision) traits.append(textElement("p", "character-detail-note", "黑暗视觉 " + speciesStats.darkvision + " 尺"));
    if (speciesStats.cantrips?.length) traits.append(textElement("p", "character-detail-note", "族裔戏法：" + speciesStats.cantrips.join("、")));
    if (speciesStats.prepared_spells?.length) traits.append(textElement("p", "character-detail-note", "族裔法术：" + speciesStats.prepared_spells.join("、")));

    const backgroundSection = addSection("背景与专长");
    backgroundSection.append(textElement("p", "character-detail-copy", background.description || ""));
    addList(backgroundSection, (background.skills || []).map(skillName).concat((background.tool_proficiencies || []).map((id) => catalog.tools?.[id] || id)));
    if (snapshot.feat?.name) backgroundSection.append(textElement("p", "character-detail-note", "起源专长：" + snapshot.feat.name));

    const features = addSection("职业特性", "character-detail-features");
    (classData.level_1_features || []).forEach((feature) => {
      const article = document.createElement("article");
      article.className = "character-trait";
      article.append(textElement("strong", "", feature.name), textElement("p", "", feature.description));
      features.append(article);
    });
    const selections = choices.class_feature_selections || {};
    (classData.level_1_choices || []).forEach((definition) => {
      const selected = selections[definition.id];
      if (selected == null) return;
      const values = Array.isArray(selected) ? selected : [selected];
      const names = values.map((value) => definition.options?.find((option) => option.id === value)?.name || skillName(value));
      features.append(textElement("p", "character-detail-note", definition.name + "：" + names.join("、")));
    });

    if (choices.details && Object.values(choices.details).some(Boolean)) {
      const personal = addSection("角色记录");
      [["背景故事", choices.details.backstory], ["外貌", choices.details.appearance], ["个性", choices.details.personality]].forEach(([label, value]) => {
        if (value) personal.append(textElement("p", "character-detail-copy", label + "：" + value));
      });
    }
  }

  if (logout) logout.addEventListener("click", async () => {
    logout.disabled = true;
    await fetch("/api/v1/auth/logout", {method: "POST"});
    window.location.assign("/login");
  });

  document.querySelectorAll(".slot-details").forEach((button) => button.addEventListener("click", async () => {
    const id = button.dataset.characterId;
    try {
      const response = await fetch("/api/v1/characters/" + encodeURIComponent(id));
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "无法读取角色");
      renderCharacter(result.character);
      if (typeof dialog.showModal === "function") dialog.showModal(); else dialog.setAttribute("open", "open");
    } catch (error) {
      status.textContent = error.message || "无法读取角色";
      status.classList.add("error");
    }
  }));
  if (close) close.addEventListener("click", () => dialog.close());

  const deleteDialog = document.getElementById("delete-character-dialog");
  if (!deleteDialog) return;
  const cancelDelete = document.getElementById("cancel-delete");
  const confirmDelete = document.getElementById("confirm-delete");
  const deleteError = document.getElementById("delete-error");

  document.querySelectorAll(".slot-delete").forEach((button) => button.addEventListener("click", () => {
    const slot = button.closest(".character-slot");
    deleteDialog.dataset.characterId = button.dataset.characterId;
    document.getElementById("delete-slot").textContent = slot.querySelector(".slot-number").textContent;
    document.getElementById("delete-name").textContent = slot.querySelector("h2").textContent;
    deleteError.textContent = "";
    deleteDialog.showModal();
  }));
  cancelDelete.addEventListener("click", () => deleteDialog.close());
  deleteDialog.addEventListener("cancel", (event) => {
    if (confirmDelete.disabled) event.preventDefault();
  });

  confirmDelete.addEventListener("click", async () => {
    if (!deleteDialog.open || confirmDelete.disabled) return;
    const id = deleteDialog.dataset.characterId;
    deleteError.textContent = "";
    cancelDelete.disabled = confirmDelete.disabled = true;
    confirmDelete.textContent = "正在删除…";
    try {
      const response = await fetch("/api/v1/characters/" + encodeURIComponent(id), {
        method: "DELETE",
        signal: AbortSignal.timeout(15000),
      });
      if (response.status === 204) {
        window.location.reload();
        return;
      }
      if (response.status === 401) deleteError.textContent = "登录已过期，请重新登录。";
      else if (response.status === 404) deleteError.textContent = "角色不存在或已被删除，请刷新页面。";
      else deleteError.textContent = "删除失败，请稍后重试。";
    } catch (_) {
      deleteError.textContent = "无法确认删除结果，请检查网络并刷新页面。";
    }
    cancelDelete.disabled = confirmDelete.disabled = false;
    confirmDelete.textContent = "确认删除";
    cancelDelete.focus();
  });
})();
