(() => {
  "use strict";

  const catalogNode = document.getElementById("rule-catalog");
  if (!catalogNode) return;

  let catalog;
  try {
    catalog = JSON.parse(catalogNode.textContent || "{}");
  } catch (error) {
    console.error("读取规则目录失败", error);
    return;
  }

  const ABILITIES = [
    ["str", "力量"], ["dex", "敏捷"], ["con", "体质"],
    ["int", "智力"], ["wis", "感知"], ["cha", "魅力"],
  ];
  const ARMOR_NAMES = {light: "轻甲", medium: "中甲", heavy: "重甲"};
  const POINT_COST = {8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9};
  const STEP_NAMES = ["基础", "属性", "技能与语言", "职业特性"];
  // Frontend test-version gate. Remove this filter to restore the complete class catalog.
  const VISIBLE_CLASS_IDS = new Set(["paladin"]);
  const OWNER_KEY = "dungeon-walker-owner-v1";
  let currentUser = null;
  try {
    currentUser = JSON.parse(document.getElementById("current-user")?.textContent || "null");
  } catch (_) {
    currentUser = null;
  }
  const DRAFT_KEY = "dungeon-walker-character-draft-v1-" + (currentUser && currentUser.id ? currentUser.id : "guest");

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const panel = $("#step-panel");
  const preview = $("#preview-panel");
  const errorBox = $("#step-errors");
  const statusBox = $("#global-status");
  const progressLabel = $("#progress-label");
  const prevButton = $("#prev-button");
  const nextButton = $("#next-button");
  const createButton = $("#create-button");
  const optionDialog = $("#option-dialog");
  const successDialog = $("#success-dialog");

  function ownerId() {
    if (currentUser && currentUser.id) return currentUser.id;
    let id = localStorage.getItem(OWNER_KEY);
    if (!id) {
      id = "local-" + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
      localStorage.setItem(OWNER_KEY, id);
    }
    return id;
  }

  function emptyBoosts() {
    return Object.fromEntries(ABILITIES.map(([key]) => [key, 0]));
  }

  function defaultState() {
    return {
      owner_id: ownerId(), name: "", species_id: "", class_id: "", background_id: "", background_tool_id: "",
      step: 0, lineage_id: null, species_choices: {},
      ability_generation: {
        method: "point_buy",
        scores: {str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8},
      },
      background_boosts: emptyBoosts(), boost_pattern: "two_one", boost_order: [],
      class_skill_ids: [], languages: ["common"],
      equipment: {armor_id: "unarmored", shield: false},
      class_feature_selections: {},
      details: {backstory: "", appearance: "", personality: ""},
    };
  }

  function loadDraft() {
    const base = defaultState();
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return base;
      const draft = JSON.parse(raw);
      // A completed draft may refer to a character deleted on another device.
      if (draft.created_character_id && currentUser?.character_ids && !currentUser.character_ids.includes(draft.created_character_id)) return base;
      // Keep old drafts and retry keys usable after removing the retired field.
      delete draft.alignment;
      if (draft.submission_signature) {
        try {
          const previous = JSON.parse(draft.submission_signature);
          delete previous.alignment;
          draft.submission_signature = JSON.stringify(previous);
        } catch (_) {
          delete draft.submission_signature;
        }
      }
      const merged = {...base, ...draft};
      merged.owner_id = base.owner_id;
      merged.details = {...base.details, ...(draft.details || {})};
      merged.equipment = {...base.equipment, armor_id: "unarmored", shield: false};
      merged.class_feature_selections = {...(draft.class_feature_selections || {})};
      merged.species_choices = {...(draft.species_choices || {})};
      merged.ability_generation = {...base.ability_generation, ...(draft.ability_generation || {})};
      merged.ability_generation.scores = {...base.ability_generation.scores, ...((draft.ability_generation || {}).scores || {})};
      const abilityValues = ABILITIES.map(([key]) => Number(merged.ability_generation.scores[key]));
      const hasValidPointBuyScores = abilityValues.every((score) => Number.isInteger(score) && POINT_COST[score] !== undefined)
        && abilityValues.reduce((sum, score) => sum + POINT_COST[score], 0) <= 27;
      if (!hasValidPointBuyScores) merged.ability_generation.scores = {...base.ability_generation.scores};
      merged.ability_generation.method = "point_buy";
      delete merged.ability_generation.rolls;
      if (merged.submission_signature) {
        try {
          const previous = JSON.parse(merged.submission_signature);
          if (previous.ability_generation) {
            previous.ability_generation = {...previous.ability_generation, ...merged.ability_generation};
            delete previous.ability_generation.rolls;
            merged.submission_signature = JSON.stringify(previous);
          }
        } catch (_) {
          delete merged.submission_signature;
          delete merged.submission_key;
          delete merged.created_character_id;
        }
      }
      merged.background_boosts = {...emptyBoosts(), ...(draft.background_boosts || {})};
      merged.class_skill_ids = Array.isArray(draft.class_skill_ids) ? draft.class_skill_ids : [];
      merged.languages = Array.isArray(draft.languages) ? draft.languages : ["common"];
      merged.background_tool_id = typeof draft.background_tool_id === "string" ? draft.background_tool_id : "";
      merged.boost_order = Array.isArray(draft.boost_order) ? draft.boost_order : [];
      merged.step = Number.isInteger(draft.step) ? Math.max(0, Math.min(3, draft.step)) : 0;
      if (draft.species_id && !draft.species_choices) merged.step = 0;
      return merged;
    } catch (_) {
      return base;
    }
  }

  let state = loadDraft();
  let dialogSelection = null;
  let activeDialogApply = null;
  let isSubmitting = false;
  let lastSubmittedSignature = "";
  let lastIdempotencyKey = "";
  let lastCreatedCharacterId = "";

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function button(text, className, action, attrs = {}) {
    const node = element("button", className || "button button-secondary", text);
    node.type = "button";
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    if (action) node.addEventListener("click", action);
    return node;
  }

  function cardHeading(eyebrow, title, description) {
    const wrap = element("div", "section-heading");
    if (eyebrow) wrap.append(element("div", "eyebrow", eyebrow));
    wrap.append(element("h2", "", title));
    if (description) wrap.append(element("p", "muted", description));
    return wrap;
  }

  function dataFor(group, id) {
    return (catalog[group] || {})[id] || null;
  }

  function displayName(group, id) {
    const item = dataFor(group, id);
    return item && item.name ? item.name : (id || "未选择");
  }

  function skillName(id) {
    return (catalog.skill_names || {})[id] || id.replaceAll("_", " ");
  }

  function standardLanguageIds() {
    if (Array.isArray(catalog.standard_languages)) return catalog.standard_languages;
    return Object.keys(catalog.languages || {}).filter((id) => id !== "druidic" && id !== "thieves_cant");
  }

  function abilityName(key) {
    return (ABILITIES.find(([id]) => id === key) || [key, key])[1];
  }

  function modifier(score) {
    return Math.floor((score - 10) / 2);
  }

  function signed(value) {
    return value >= 0 ? "+" + value : String(value);
  }

  function selectedSkills() {
    const background = dataFor("backgrounds", state.background_id);
    const trained = [...(background ? background.skills : []), ...state.class_skill_ids];
    if (state.species_choices.skill_id) trained.push(state.species_choices.skill_id);
    return Array.from(new Set(trained));
  }

  function sizeName(id) {
    return id === "small" ? "小型" : "中型";
  }

  function lineageSummary(lineage) {
    return [
      lineage.speed && "速度 " + lineage.speed + " 尺",
      lineage.darkvision && "黑暗视觉 " + lineage.darkvision + " 尺",
      lineage.damage_type && lineage.damage_type + "吐息与抗性",
      lineage.resistances && lineage.resistances.join("、") + "抗性",
      lineage.cantrips && "戏法「" + lineage.cantrips.join("」「") + "」",
      lineage.description,
    ].filter(Boolean).join(" · ");
  }

  function selectedLineage(species) {
    return species?.lineages?.find((item) => item.id === state.lineage_id);
  }

  function chosenLanguages() {
    return Array.from(new Set(state.languages));
  }

  function scoreMap() {
    const base = state.ability_generation.scores || {};
    const boosts = state.background_boosts || {};
    return Object.fromEntries(ABILITIES.map(([key]) => [key, (Number(base[key]) || 0) + (Number(boosts[key]) || 0)]));
  }

  // The preview endpoint and create endpoint share the same server-side rules.
  // Key by mechanical choices only, so typing a name does not send a request.
  let previewKey = "";
  let previewController;
  let previewResult;
  let previewError;
  let traceOpen = false;

  function renderPreview() {
    if (!preview) return;
    const {class_id, species_id, lineage_id, background_id, ability_generation, background_boosts, choices} = buildPayload();
    const body = JSON.stringify({class_id, species_id, lineage_id, background_id, ability_generation, background_boosts, choices});
    if (body !== previewKey) {
      previewKey = body;
      previewController?.abort();
      previewController = new AbortController();
      previewResult = null;
      previewError = "";
      requestPreview(body, previewController.signal);
    }
    if (previewResult || previewError || !preview.querySelector(".stat-grid")) paintPreview(previewResult);
    else preview.setAttribute("aria-busy", "true");
  }

  async function requestPreview(body, signal) {
    try {
      const response = await fetch("/api/v1/characters/preview", {
        method: "POST", headers: {"Content-Type": "application/json"}, body, signal,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(humanizeError(result.error));
      if (signal.aborted) return;
      previewResult = result.derived;
    } catch (error) {
      if (signal.aborted) return;
      previewError = "预览暂时不可用。请检查角色选择或服务连接。";
    }
    paintPreview(previewResult);
  }

  function saveDraft() {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(state));
  }

  function announce(message, isError = false) {
    if (!statusBox) return;
    statusBox.textContent = message || "";
    statusBox.classList.toggle("is-error", Boolean(isError));
  }

  function showErrors(messages) {
    errorBox.replaceChildren();
    errorBox.hidden = !messages || !messages.length;
    if (!messages || !messages.length) return;
    const list = element("ul", "error-list");
    messages.forEach((message) => list.append(element("li", "", message)));
    errorBox.append(list);
  }

  function markChanged(message) {
    delete state.created_character_id;
    delete state.submission_signature;
    delete state.submission_key;
    saveDraft();
    lastSubmittedSignature = "";
    announce(message);
    renderPreview();
    renderNavigation();
  }

  function renderNavigation() {
    $$('button[data-step]').forEach((node) => {
      const index = Number(node.dataset.step);
      node.classList.toggle("active", index === state.step);
      node.setAttribute("aria-current", index === state.step ? "step" : "false");
    });
    if (progressLabel) progressLabel.textContent = "第 " + (state.step + 1) + " 步，共 4 步 · " + STEP_NAMES[state.step];
    if (prevButton) prevButton.disabled = state.step === 0 || isSubmitting;
    if (nextButton) nextButton.hidden = state.step === 3;
    if (createButton) {
      createButton.hidden = state.step !== 3;
      createButton.disabled = isSubmitting;
      createButton.textContent = isSubmitting ? "正在创建…" : state.created_character_id ? "查看已创建角色" : "创建角色";
    }
  }

  function paintPreview(stats) {
    preview.replaceChildren();
    preview.setAttribute("aria-busy", String(!stats && !previewError));
    const cls = dataFor("classes", state.class_id);
    const species = dataFor("species", state.species_id);
    const bg = dataFor("backgrounds", state.background_id);
    const top = element("div", "preview-hero");
    top.append(element("div", "preview-monogram", state.name.trim() ? state.name.trim().slice(0, 1) : "?") );
    const identity = element("div", "preview-identity");
    identity.append(element("h2", "preview-name", state.name.trim() || "未命名角色"));
    identity.append(element("p", "muted", [displayName("species", state.species_id), displayName("classes", state.class_id)].filter((name) => name !== "未选择").join(" · ") || "完成基础选择以生成角色卡"));
    top.append(identity);
    preview.append(top);

    const meta = element("div", "preview-tags");
    if (bg) meta.append(element("span", "tag", bg.name));
    if (previewError) {
      preview.append(element("p", "muted", previewError), button("重新计算", "text-button", () => {
        previewKey = "";
        renderPreview();
      }));
      return;
    }
    if (!stats) {
      preview.append(element("p", "muted", "正在计算角色属性…"));
      return;
    }
    if (species) {
      meta.append(element("span", "tag", sizeName(stats.species.size)));
      meta.append(element("span", "tag", "速度 " + stats.speed + " 尺"));
    }
    if (stats.senses.blindsight) meta.append(element("span", "tag", "盲视 " + stats.senses.blindsight + " 尺"));
    preview.append(meta);

    const statGrid = element("div", "stat-grid");
    const statList = [
      ["生命值", stats.hit_points.maximum ?? "—"],
      ["护甲等级", cls ? stats.armor_class : "—"],
      ["先攻", state.class_id ? signed(stats.initiative) : "—"],
      ["熟练加值", cls ? signed(stats.proficiency_bonus) : "—"],
    ];
    statList.forEach(([label, value]) => {
      const card = element("div", "stat");
      card.append(element("span", "stat-label", label), element("strong", "stat-value", value));
      statGrid.append(card);
    });
    preview.append(statGrid);
    if (cls) {
      const details = window.calculationDetails(stats);
      details.open = traceOpen;
      details.addEventListener("toggle", () => {
        if (details.isConnected) traceOpen = details.open;
      });
      preview.append(details);
    }
    const training = stats.armor_training.map((id) => ARMOR_NAMES[id] || id);
    if (stats.shield_training) training.push("盾牌");
    if (stats.weapon_training.includes("martial")) training.push("军用武器");
    if (training.length) preview.append(element("p", "preview-equipment-note", "受训项目 · " + training.join("、")));

    const abilityList = element("div", "preview-abilities");
    ABILITIES.forEach(([key, label]) => {
      const item = element("div", "preview-ability");
      item.append(element("span", "preview-ability-name", label), element("strong", "", signed(stats.ability_modifiers[key])));
      abilityList.append(item);
    });
    preview.append(element("h3", "preview-section-title", "属性调整值"), abilityList);

    if (cls) {
      const skillWrap = element("div", "preview-skills");
      const bgSkills = new Set(bg ? bg.skills : []);
      const selected = stats.skill_proficiencies;
      selected.forEach((id) => {
        const item = element("div", "preview-skill");
        item.append(element("span", "", skillName(id)), element("strong", "", signed(stats.skills[id])));
        if (bgSkills.has(id)) item.append(element("span", "skill-source", "背景"));
        if (state.species_choices.skill_id === id) item.append(element("span", "skill-source", "族裔"));
        skillWrap.append(item);
      });
      if (!selected.length) skillWrap.append(element("p", "muted", "完成技能选择后在此显示熟练项。"));
      preview.append(element("h3", "preview-section-title", "熟练技能"), skillWrap);
    }

    if (stats.spellcasting) {
      const spell = element("div", "preview-spell-note", "法术豁免 DC " + stats.spellcasting.spell_save_dc + " · 法术攻击 " + signed(stats.spellcasting.spell_attack_bonus));
      preview.append(spell);
      const magic = stats.spellcasting;
      const notes = [
        magic.extra_cantrips && "额外戏法名额 +" + magic.extra_cantrips,
        magic.prepared_spells.length && "始终准备 · " + magic.prepared_spells.join("、"),
        magic.at_will_self.length && "可随时对自身施放 · " + magic.at_will_self.map((id) => catalog.spells[id].name).join("、"),
      ];
      notes.filter(Boolean).forEach((text) => preview.append(element("p", "preview-traits-note", text)));

    }
    if (cls && cls.level_1_features) {
      const featureList = element("ul", "preview-feature-list");
      cls.level_1_features.forEach((feature) => {
        const row = element("li", "");
        row.append(element("strong", "", feature.name), element("span", "", feature.description));
        featureList.append(row);
      });
      preview.append(element("h3", "preview-section-title", "1 级职业特性"), featureList);
      const selections = Object.entries(state.class_feature_selections || {});
      if (selections.length) {
        const selectedFeatures = element("div", "preview-feature-selections");
        (cls.level_1_choices || []).forEach((choice) => {
          const raw = state.class_feature_selections[choice.id];
          if (!raw || (Array.isArray(raw) && !raw.length)) return;
          const selectedNames = choice.type === "skills"
            ? raw.map(skillName)
            : (choice.options || []).filter((option) => (Array.isArray(raw) ? raw : [raw]).includes(option.id)).map((option) => option.name);
          if (selectedNames.length) selectedFeatures.append(element("p", "", choice.name + " · " + selectedNames.join("、")));
        });
        if (selectedFeatures.childNodes.length) preview.append(element("h3", "preview-section-title", "职业选择"), selectedFeatures);
      }
    }
    if (species) {
      const lineage = selectedLineage(species);
      const ability = stats.species.spellcasting_ability;
      const traits = stats.species.traits.map((name) => name === "黑暗视觉" ? name + " " + stats.senses.darkvision + " 尺" : name);
      preview.append(element("h3", "preview-section-title", "1 级族裔特性"), element("p", "preview-traits-note", traits.join("、")));
      const notes = [
        lineage && [lineage.name, lineage.description].filter(Boolean).join(" · "),
        stats.species.breath_damage_type && stats.species.breath_damage_type + "吐息 · 豁免 DC " + stats.species.breath_save_dc,
        stats.resistances.length && stats.resistances.join("、") + "抗性",
        stats.species.cantrips.length && "戏法「" + stats.species.cantrips.join("」「") + "」",
        stats.species.prepared_spells.length && "始终准备 · " + stats.species.prepared_spells.join("、"),
        ability && abilityName(ability) + "施法 · 族裔法术豁免 DC " + stats.species.spell_save_dc,
        stats.species.origin_feat_id && "额外起源专长 · " + catalog.feats[stats.species.origin_feat_id],
      ];
      notes.filter(Boolean).forEach((note) => preview.append(element("p", "preview-traits-note", note)));
    }
    if (bg) {
      const featName = (catalog.feats || {})[bg.origin_feat_id] || bg.origin_feat_id;
      preview.append(element("h3", "preview-section-title", "背景起源专长"), element("p", "preview-traits-note", featName));
    }
    const languages = stats.languages.map((id) => catalog.languages[id] || id);
    if (languages.length) preview.append(element("p", "preview-language-note", "语言 · " + languages.join("、")));
    const backgroundTools = stats.tool_proficiencies.map((id) => catalog.tools[id] || id);
    if (backgroundTools.length) preview.append(element("p", "preview-language-note", "工具熟练 · " + backgroundTools.join("、")));
  }

  function fieldLabel(text, required = false) {
    const label = element("span", "field-label", text);
    if (required) label.append(element("span", "required", " *"));
    return label;
  }

  function textField(labelText, value, placeholder, onChange, maxLength = 80) {
    const wrap = element("label", "field");
    wrap.append(fieldLabel(labelText, labelText === "角色名"));
    const input = element("input", "text-input");
    input.type = "text";
    input.value = value || "";
    input.placeholder = placeholder || "";
    input.maxLength = maxLength;
    input.addEventListener("input", () => onChange(input.value));
    wrap.append(input);
    return wrap;
  }

  function renderChoiceCard(title, group, id, description, hint, onClick) {
    const wrapper = element("div", "field");
    wrapper.append(fieldLabel(title, true));
    const buttonNode = button("", "choice-button");
    buttonNode.setAttribute("aria-haspopup", "dialog");
    buttonNode.addEventListener("click", onClick);
    const icon = element("span", "choice-icon", group === "species" ? "✧" : group === "classes" ? "⚔" : "⌂");
    const copy = element("span", "choice-copy");
    copy.append(element("strong", "choice-title", id ? displayName(group, id) : "选择" + title));
    copy.append(element("span", "choice-summary", description || (id ? "点击更换选择" : "点击浏览可选项目")));
    const right = element("span", "choice-end");
    if (hint) right.append(element("span", "tag", hint));
    buttonNode.append(icon, copy, right);
    wrapper.append(buttonNode);
    return wrapper;
  }

  function openCatalogDialog(title, items, selectedId, onApply) {
    const titleNode = $("#dialog-title");
    const list = $("#option-list");
    const search = $("#option-search");
    const detail = $("#dialog-detail");
    const confirm = $("#dialog-confirm");
    titleNode.textContent = title;
    list.replaceChildren();
    search.value = "";
    dialogSelection = selectedId || "";
    activeDialogApply = onApply;
    list.scrollTop = 0;

    function updateDetail(item) {
      detail.replaceChildren();
      detail.scrollTop = 0;
      detail.classList.toggle("show-species", Boolean(item.traits));
      detail.append(element("div", "eyebrow", item.traits ? "类人生物" : item.category || "角色选项"));
      detail.append(element("h3", "option-title", item.name));
      const summaryParts = [];
      if (item.hit_die) summaryParts.push("生命骰 d" + item.hit_die);
      if (item.speed) summaryParts.push("速度 " + item.speed + " 尺");
      if (item.size) summaryParts.push((item.size_options || [item.size]).map(sizeName).join("或"));
      if (item.skill_choices) summaryParts.push("选择 " + item.skill_choices + " 项职业技能");
      if (item.origin_feat_id) summaryParts.push("起源专长：" + ((catalog.feats || {})[item.origin_feat_id] || item.origin_feat_id));
      if (summaryParts.length) detail.append(element("div", "option-meta", summaryParts.join(" · ")));
      detail.append(element("p", "option-description", item.description || "此选项没有额外说明。"));
      if (item.primary_abilities) detail.append(element("p", "muted", "主要属性：" + item.primary_abilities.map(abilityName).join(" / ")));
      if (item.skills) detail.append(element("p", "muted", "背景技能：" + item.skills.map(skillName).join("、")));
      if (item.ability_options) detail.append(element("p", "muted", "背景属性选项：" + item.ability_options.map(abilityName).join("、")));
      if (item.armor_training?.length) detail.append(element("p", "muted", "护甲受训 · " + item.armor_training.map((id) => ARMOR_NAMES[id] || id).join("、")));
      function addFeatures(heading, features) {
        detail.append(element("h4", "", heading));
        const featureList = element("ul", "option-feature-list");
        features.forEach((feature) => {
          const row = element("li", "");
          row.append(element("strong", "", feature.name), element("span", "", feature.description));
          featureList.append(row);
        });
        detail.append(featureList);
      }
      if (item.level_1_features?.length) addFeatures("1 级职业特性", item.level_1_features);
      if (item.traits) {
        addFeatures("1 级族裔特性", item.traits.map((name) => ({name, description: item.trait_details[name]})));
        if (item.lineages) addFeatures(item.lineage_label + " · 选择一项", item.lineages.map((entry) => ({
          name: entry.name, description: lineageSummary(entry),
        })));
        const later = item.later_traits || item.lineages?.filter((entry) => entry.later_spells).map((entry) =>
          entry.name + " · 3 级「" + entry.later_spells[0] + "」 · 5 级「" + entry.later_spells[1] + "」");
        if (later?.length) {
          detail.append(element("h4", "", "升级后获得"));
          later.forEach((text) => detail.append(element("p", "muted", text)));
        }
      }
    }

    function paintOptions(query = "") {
      list.replaceChildren();
      const normalizedQuery = query.trim().toLocaleLowerCase();
      const visible = items.filter(([id, item]) => !normalizedQuery || [
        id, item.name, item.description, ...(item.traits || []), ...Object.values(item.trait_details || {}),
        ...(item.level_1_features || []).map((feature) => feature.name + " " + feature.description),
        ...(item.lineages || []).map((entry) => entry.name + " " + lineageSummary(entry)),
        ...(item.later_traits || []),
      ].join(" ").toLocaleLowerCase().includes(normalizedQuery));
      const selected = visible.find(([id]) => id === dialogSelection);
      confirm.disabled = !selected;
      if (!selected) {
        detail.classList.remove("show-species");
        detail.replaceChildren(element("div", "empty-state", "选择一个选项查看说明"));
      }
      if (!visible.length) {
        list.append(element("p", "empty-state", "没有匹配选项"));
        return;
      }
      visible.forEach(([id, item]) => {
        const card = button("", "option-card" + (dialogSelection === id ? " selected" : ""), () => {
          dialogSelection = id;
          confirm.disabled = false;
          $$(".option-card", list).forEach((node) => {
            node.classList.toggle("selected", node.dataset.optionId === id);
            node.setAttribute("aria-pressed", String(node.dataset.optionId === id));
          });
          updateDetail(item);
          card.scrollIntoView({block: "nearest"});
        }, {"data-option-id": id, "aria-pressed": String(dialogSelection === id)});
        card.append(element("strong", "option-title", item.name));
        const meta = [];
        if (item.hit_die) meta.push("d" + item.hit_die);
        if (item.speed) meta.push(item.speed + " 尺");
        if (item.size) meta.push((item.size_options || [item.size]).map(sizeName).join("或"));
        if (item.origin_feat_id) meta.push("起源专长");
        if (meta.length) card.append(element("span", "option-meta", meta.join(" · ")));
        card.append(element("span", "option-description", item.description || ""));
        list.append(card);
      });
      if (selected) updateDetail(selected[1]);
    }

    search.oninput = () => paintOptions(search.value);
    paintOptions();
    if (typeof optionDialog.showModal === "function") optionDialog.showModal();
    else optionDialog.setAttribute("open", "open");
    $(".option-card.selected", list)?.scrollIntoView({block: "nearest"});
  }

  function selectOption(title, group, selectedId, apply) {
    let items = group === "species" ? catalog.species_order.map((id) => [id, catalog.species[id]]) : Object.entries(catalog[group] || {});
    if (group === "classes") items = items.filter(([id]) => VISIBLE_CLASS_IDS.has(id));
    $("#option-search").placeholder = group === "species" ? "搜索族裔、特性或血系…" : "搜索名称或描述…";
    openCatalogDialog(title, items, selectedId, apply);
  }

  function chooseSpecies(id) {
    if (id === state.species_id) return;
    const species = dataFor("species", id);
    state.species_id = id;
    state.lineage_id = null;
    state.species_choices = species.size_options ? {size: species.size} : {};
    markChanged();
    renderStep();
  }

  function speciesField(title, key, options, onChange) {
    const field = element("label", "field");
    const select = element("select", "select-input");
    select.name = key;
    const current = key === "lineage_id" ? state.lineage_id : state.species_choices[key];
    select.append(new Option("请选择" + title, ""));
    options.forEach(([id, label]) => select.append(new Option(label, id, false, current === id)));
    select.addEventListener("change", () => {
      if (key === "lineage_id") state.lineage_id = select.value || null;
      else if (select.value) state.species_choices[key] = select.value;
      else delete state.species_choices[key];
      markChanged();
      if (onChange) onChange();
    });
    field.append(fieldLabel(title, true), select);
    return field;
  }

  function renderSpeciesOptions(grid, species) {
    if (!species?.size_options && !species?.lineages) return;
    const fields = element("div", "species-fields");
    if (species.size_options) {
      fields.append(speciesField("体型", "size", species.size_options.map((id) => [id, sizeName(id)])));
    }
    if (species.lineages) {
      const note = element("p", "species-note");
      function updateNote() {
        const lineage = selectedLineage(species);
        note.hidden = !lineage;
        note.textContent = lineage ? lineageSummary(lineage) : "";
      }
      const options = species.lineages.map((entry) => [entry.id, entry.name + (entry.damage_type ? " · " + entry.damage_type : "")]);
      fields.append(speciesField(species.lineage_label, "lineage_id", options, updateNote));
      if (species.spellcasting_options) {
        fields.append(speciesField("族裔施法属性", "spellcasting_ability", species.spellcasting_options.map((id) => [id, abilityName(id)])));
      }
      updateNote();
      fields.append(note);
    }
    grid.append(fields);
  }

  function renderBasic() {
    panel.append(cardHeading("第一步 · 基础", "你的冒险者是谁？", "为角色选择族裔、职业与背景。点开选项卡可阅读简介。"));
    panel.append(textField("角色名", state.name, "给角色取个名字", (value) => { state.name = value; markChanged(); }, 50));
    const grid = element("div", "choice-grid");
    const species = dataFor("species", state.species_id);
    grid.append(renderChoiceCard("族裔", "species", state.species_id, species?.description, "族裔特性", () => selectOption("选择族裔", "species", state.species_id, chooseSpecies)));
    renderSpeciesOptions(grid, species);
    grid.append(renderChoiceCard("职业", "classes", state.class_id, (dataFor("classes", state.class_id) || {}).description, state.class_id ? "1 级特性" : "核心能力", () => selectOption("选择职业", "classes", state.class_id, (id) => { state.class_id = id; state.class_skill_ids = []; state.class_feature_selections = {}; state.equipment = {armor_id: "unarmored", shield: false}; markChanged(); renderStep(); })));
    grid.append(renderChoiceCard("背景", "backgrounds", state.background_id, (dataFor("backgrounds", state.background_id) || {}).description, "属性与起源专长", () => selectOption("选择背景", "backgrounds", state.background_id, (id) => {
      if (state.background_id === id) return;
      const previousSkills = state.class_skill_ids.length;
      const previousSpecies = {...state.species_choices};
      const hadBoosts = state.boost_order.length > 0;
      state.background_id = id;
      state.background_tool_id = "";
      state.background_boosts = emptyBoosts();
      state.boost_order = [];
      const automaticSkills = new Set((dataFor("backgrounds", id) || {}).skills || []);
      state.class_skill_ids = state.class_skill_ids.filter((skill) => !automaticSkills.has(skill));
      if (automaticSkills.has(state.species_choices.skill_id)) delete state.species_choices.skill_id;
      const feat = dataFor("backgrounds", id).origin_feat_id;
      if (feat !== "skilled" && feat === state.species_choices.origin_feat_id) delete state.species_choices.origin_feat_id;
      const cleared = hadBoosts || previousSkills !== state.class_skill_ids.length
        || previousSpecies.skill_id !== state.species_choices.skill_id
        || previousSpecies.origin_feat_id !== state.species_choices.origin_feat_id;
      markChanged(cleared ? "背景已更换，请重新检查属性提升和技能、专长选择。" : "");
      renderStep();
    })));
    panel.append(grid);

    panel.append(element("div", "info-box", "角色等级固定为 1 级。属性、技能、豁免、生命值和护甲等级会在后续步骤自动计算。"));
  }

  function renderAbilityPointBuy() {
    const scores = state.ability_generation.scores;
    const spent = ABILITIES.reduce((sum, [key]) => sum + (POINT_COST[Number(scores[key])] ?? 99), 0);
    const bar = element("div", "point-buy-summary");
    bar.append(element("strong", "", "27 点购点"), element("span", "counter", "已用 " + spent + " / 27"));
    panel.append(bar);
    const grid = element("div", "ability-grid ability-grid-point-buy");
    ABILITIES.forEach(([key, name]) => {
      const card = element("div", "ability-card point-buy-card");
      card.append(element("span", "ability-label", name));
      const controls = element("div", "boost-control");
      const minus = button("−", "button button-quiet", () => {
        if (scores[key] > 8) { scores[key] -= 1; markChanged(); renderStep(); }
      }, {"aria-label": "降低" + name, "data-score-action": "minus"});
      minus.disabled = scores[key] <= 8;
      const value = element("strong", "ability-score", scores[key]);
      const plus = button("+", "button button-quiet", () => {
        const next = scores[key] + 1;
        if (next <= 15 && spent - POINT_COST[scores[key]] + POINT_COST[next] <= 27) { scores[key] = next; markChanged(); renderStep(); }
      }, {"aria-label": "提高" + name, "data-score-action": "plus"});
      plus.disabled = scores[key] >= 15 || spent - POINT_COST[scores[key]] + POINT_COST[scores[key] + 1] > 27;
      controls.append(minus, value, plus);
      card.append(controls, element("span", "ability-modifier", "调整值 " + signed(modifier(scores[key]))));
      grid.append(card);
    });
    panel.append(grid);
  }

  function renderBoosts() {
    const bg = dataFor("backgrounds", state.background_id);
    const allowed = bg ? bg.ability_options : [];
    const pattern = element("div", "segmented");
    [["two_one", "+2 / +1"], ["three_one", "三个 +1"]].forEach(([value, label]) => {
      const option = button(label, "segment" + (state.boost_pattern === value ? " selected" : ""), () => {
        state.boost_pattern = value;
        state.boost_order = [];
        state.background_boosts = emptyBoosts();
        markChanged();
        renderStep();
      });
      option.setAttribute("aria-pressed", String(state.boost_pattern === value));
      pattern.append(option);
    });
    panel.append(pattern);
    panel.append(element("p", "muted", "背景「" + bg.name + "」允许提升：" + allowed.map(abilityName).join("、") + "。选取两个不同属性（+2/+1）或三个不同属性（各 +1）。"));
    const grid = element("div", "boost-row");
    allowed.forEach((key) => {
      const chosenIndex = state.boost_order.indexOf(key);
      const amount = chosenIndex < 0 ? 0 : state.boost_pattern === "three_one" ? 1 : chosenIndex === 0 ? 2 : 1;
      const choice = button("", "boost-choice" + (amount ? " selected" : ""), () => {
        const currentIndex = state.boost_order.indexOf(key);
        if (currentIndex >= 0) state.boost_order.splice(currentIndex, 1);
        else {
          const limit = state.boost_pattern === "three_one" ? 3 : 2;
          if (state.boost_order.length >= limit) return;
          state.boost_order.push(key);
        }
        state.background_boosts = emptyBoosts();
        state.boost_order.forEach((boostKey, index) => {
          state.background_boosts[boostKey] = state.boost_pattern === "three_one" ? 1 : index === 0 ? 2 : 1;
        });
        markChanged();
        renderStep();
      });
      choice.append(element("span", "ability-label", abilityName(key)), element("strong", "boost-value", amount ? "+" + amount : "选择"));
      grid.append(choice);
    });
    panel.append(grid);
    const completed = state.boost_order.length === (state.boost_pattern === "three_one" ? 3 : 2);
    if (!completed) panel.append(element("div", "warning-box", "还需选择 " + ((state.boost_pattern === "three_one" ? 3 : 2) - state.boost_order.length) + " 项属性。"));
  }

  function renderAttributes() {
    panel.append(cardHeading("第二步 · 属性", "安排你的能力值", "使用 27 点购点分配六项属性，再应用背景提供的属性提升。"));
    renderAbilityPointBuy();
    if (state.background_id) {
      panel.append(element("hr", "divider"), cardHeading("背景属性提升", "来自「" + displayName("backgrounds", state.background_id) + "」"));
      renderBoosts();
    } else panel.append(element("div", "warning-box", "请先在基础步骤选择背景。"));
    const values = scoreMap();
    const maxFinal = Math.max(...ABILITIES.map(([key]) => values[key]));
    if (maxFinal > 20) panel.append(element("div", "error-list", "最终属性不能超过 20。"));
  }

  function renderSkills() {
    const cls = dataFor("classes", state.class_id);
    const bg = dataFor("backgrounds", state.background_id);
    panel.append(cardHeading("第三步 · 技能与语言", "选择训练方向", "背景技能会自动获得；从职业列表中选取规定数量的额外熟练。"));
    if (!cls || !bg) {
      panel.append(element("div", "warning-box", "请先完成基础步骤中的职业和背景选择。"));
      return;
    }
    const auto = element("div", "info-box");
    auto.append(element("strong", "", "背景自动熟练"));
    auto.append(element("p", "", bg.skills.map(skillName).join("、")));
    panel.append(auto);
    const species = dataFor("species", state.species_id);
    if (species?.skill_options) {
      const fields = element("div", "species-fields");
      const available = species.skill_options.filter((id) => !bg.skills.includes(id) && !state.class_skill_ids.includes(id));
      fields.append(speciesField(species.name + "技能", "skill_id", available.map((id) => [id, skillName(id)]), renderStep));
      if (species.feat_options) {
        const feats = species.feat_options.filter((id) => id === "skilled" || id !== bg.origin_feat_id);
        fields.append(speciesField("额外起源专长", "origin_feat_id", feats.map((id) => [id, catalog.feats[id]])));
      }
      if (!available.length) fields.append(element("p", "species-note", "可选技能均已占用，请先取消一项职业技能。"));
      panel.append(fields);
    }
    const skillHeading = element("div", "section-heading compact-heading");
    skillHeading.append(element("h3", "", "职业技能"), element("span", "counter", "已选 " + state.class_skill_ids.length + " / " + cls.skill_choices));
    panel.append(skillHeading);
    const skills = element("div", "skill-grid");
    const backgroundSkills = new Set(bg.skills);
    (cls.skill_options || []).forEach((id) => {
      const already = backgroundSkills.has(id) || state.species_choices.skill_id === id;
      const selected = state.class_skill_ids.includes(id);
      const item = button("", "skill-option" + (selected ? " selected" : "") + (already ? " unavailable" : ""), () => {
        if (already) return;
        if (selected) state.class_skill_ids = state.class_skill_ids.filter((skill) => skill !== id);
        else if (state.class_skill_ids.length < cls.skill_choices) state.class_skill_ids.push(id);
        markChanged();
        renderStep();
      });
      item.append(element("span", "skill-checkbox", selected ? "✓" : already ? "·" : ""), element("span", "", skillName(id)));
      item.append(element("span", "skill-source", already ? (backgroundSkills.has(id) ? "背景" : "族裔") : abilityName((catalog.skills || {})[id] || "int")));
      skills.append(item);
    });
    panel.append(skills);
    const standardLanguages = new Set(standardLanguageIds());
    const currentLanguages = new Set(state.languages.filter((id) => id !== "common" && standardLanguages.has(id)));
    state.languages = ["common", ...Array.from(currentLanguages)];
    const langHeading = element("div", "section-heading compact-heading");
    langHeading.append(element("h3", "", "语言"), element("span", "counter", "通用语 + " + currentLanguages.size + " / 2"));
    panel.append(langHeading);
    panel.append(element("p", "muted", "创建时选择通用语和另外两门标准语言。"));
    const languageGrid = element("div", "language-grid");
    const languageIds = standardLanguageIds().filter((id) => id !== "common");
    languageIds.forEach((id) => {
      const selected = currentLanguages.has(id);
      const checkbox = button("", "check-option" + (selected ? " selected" : ""), () => {
        if (selected) currentLanguages.delete(id);
        else if (currentLanguages.size < 2) currentLanguages.add(id);
        state.languages = ["common", ...Array.from(currentLanguages)];
        markChanged();
        renderStep();
      }, {"aria-pressed": String(selected)});
      checkbox.append(element("span", "skill-checkbox", selected ? "✓" : ""), element("span", "", (catalog.languages || {})[id] || id));
      languageGrid.append(checkbox);
    });
    panel.append(languageGrid);
    const tools = (bg.tool_proficiencies || []).map((id) => (catalog.tools || {})[id] || id);
    if (tools.length) panel.append(element("div", "info-box", "背景工具熟练：" + tools.join("、")));
    if (bg.tool_choice) {
      const wrap = element("section", "feature-choice");
      wrap.append(element("h3", "", bg.tool_choice.name));
      wrap.append(element("p", "muted", "选择一项工具熟练。"));
      const optionGrid = element("div", "feature-option-grid");
      (bg.tool_choice.options || []).forEach((optionData) => {
        const active = state.background_tool_id === optionData.id;
        const option = button("", "feature-option" + (active ? " selected" : ""), () => {
          state.background_tool_id = optionData.id;
          markChanged();
          renderStep();
        }, {"aria-pressed": String(active)});
        option.append(element("strong", "", optionData.name || (catalog.tools || {})[optionData.id] || optionData.id));
        optionGrid.append(option);
      });
      wrap.append(optionGrid);
      panel.append(wrap);
    }
  }

  function renderClassFeatureChoices(cls) {
    const choices = (cls && cls.level_1_choices) || [];
    if (!choices.length) return;
    panel.append(element("div", "section-heading compact-heading", "职业特性选择"));
    choices.forEach((choice) => {
      const wrap = element("section", "feature-choice");
      wrap.append(element("h3", "", choice.name));
      if (choice.description) wrap.append(element("p", "muted", choice.description));
      const current = state.class_feature_selections[choice.id];
      if (choice.type === "skills") {
        const selected = Array.isArray(current) ? current.filter((id) => selectedSkills().includes(id)) : [];
        state.class_feature_selections[choice.id] = selected;
        const heading = element("div", "section-heading compact-heading");
        heading.append(element("span", "counter", "已选 " + selected.length + " / " + choice.count));
        wrap.append(heading);
        const skillGrid = element("div", "skill-grid");
        selectedSkills().forEach((id) => {
          const active = selected.includes(id);
          const option = button("", "skill-option" + (active ? " selected" : ""), () => {
            const next = Array.isArray(state.class_feature_selections[choice.id]) ? state.class_feature_selections[choice.id].slice() : [];
            if (next.includes(id)) state.class_feature_selections[choice.id] = next.filter((skill) => skill !== id);
            else if (next.length < choice.count) state.class_feature_selections[choice.id] = [...next, id];
            markChanged();
            renderStep();
          }, {"aria-pressed": String(active)});
          option.append(element("span", "skill-checkbox", active ? "✓" : ""), element("span", "", skillName(id)));
          skillGrid.append(option);
        });
        wrap.append(skillGrid);
      } else {
        const optionGrid = element("div", "feature-option-grid");
        (choice.options || []).forEach((optionData) => {
          const active = current === optionData.id;
          const languageConflict = choice.id === "rogue_language" && chosenLanguages().includes(optionData.id);
          const option = button("", "feature-option" + (active ? " selected" : ""), () => {
            if (languageConflict) return;
            state.class_feature_selections[choice.id] = optionData.id;
            markChanged();
            renderStep();
          }, {"aria-pressed": String(active)});
          option.disabled = languageConflict && !active;
          option.classList.toggle("unavailable", languageConflict && !active);
          option.append(element("strong", "", optionData.name), element("span", "muted", optionData.description || ""));
          optionGrid.append(option);
        });
        wrap.append(optionGrid);
      }
      panel.append(wrap);
    });
  }

  function renderReview() {
    const cls = dataFor("classes", state.class_id);
    panel.append(cardHeading("第四步 · 职业特性", "确认冒险者", "请核对角色信息，确认后创建角色。"));
    renderClassFeatureChoices(cls);
  }

  function renderStep() {
    showErrors([]);
    panel.replaceChildren();
    if (state.step === 0) renderBasic();
    else if (state.step === 1) renderAttributes();
    else if (state.step === 2) renderSkills();
    else renderReview();
    renderNavigation();
    renderPreview();
  }

  function validateStep(step) {
    const errors = [];
    const species = dataFor("species", state.species_id);
    const choices = state.species_choices;
    if (step === 0) {
      if (!state.name.trim()) errors.push("请填写角色名。");
      if (state.name.trim().length > 50) errors.push("角色名不能超过 50 个字符。");
      if (!species) errors.push("请选择族裔。");
      if (species?.size_options && !species.size_options.includes(choices.size)) errors.push("请选择体型。");
      if (species?.lineages && !selectedLineage(species)) errors.push("请选择" + species.lineage_label + "。");
      if (species?.spellcasting_options && !species.spellcasting_options.includes(choices.spellcasting_ability)) errors.push("请选择族裔施法属性。");
      if (!state.class_id) errors.push("请选择职业。");
      if (!state.background_id) errors.push("请选择背景。");
    }
    if (step === 1) {
      const values = ABILITIES.map(([key]) => Number(state.ability_generation.scores[key]));
      const spent = values.reduce((sum, value) => sum + (POINT_COST[value] === undefined ? 99 : POINT_COST[value]), 0);
      if (values.some((value) => !Number.isInteger(value) || POINT_COST[value] === undefined)) errors.push("每项购点属性必须在 8–15 之间。");
      if (spent !== 27) errors.push("购点属性必须正好花费 27 点（当前 " + spent + " 点）。");
      const bg = dataFor("backgrounds", state.background_id);
      if (!bg) errors.push("请先选择背景。");
      else {
        const amount = state.boost_pattern === "three_one" ? 3 : 2;
        if (state.boost_order.length !== amount) errors.push("请完成背景提供的属性提升。");
        if (state.boost_order.some((key) => !bg.ability_options.includes(key))) errors.push("背景属性提升包含不允许的属性。");
      }
      if (ABILITIES.some(([key]) => Number(state.ability_generation.scores[key]) + Number(state.background_boosts[key] || 0) > 20)) errors.push("最终属性不能超过 20。");
    }
    if (step === 2) {
      const cls = dataFor("classes", state.class_id);
      const bg = dataFor("backgrounds", state.background_id);
      if (!cls || !bg) errors.push("请先完成基础步骤。");
      else {
        if (species?.skill_options && (!species.skill_options.includes(choices.skill_id) || bg.skills.includes(choices.skill_id) || state.class_skill_ids.includes(choices.skill_id))) errors.push("请为" + species.name + "选择一项不重复的族裔技能。");
        if (species?.feat_options && (!species.feat_options.includes(choices.origin_feat_id) || (choices.origin_feat_id !== "skilled" && choices.origin_feat_id === bg.origin_feat_id))) errors.push("请选择有效的额外起源专长。");
        if (state.class_skill_ids.length !== cls.skill_choices) errors.push("请从职业列表选择 " + cls.skill_choices + " 项技能。");
        if (new Set(state.class_skill_ids).size !== state.class_skill_ids.length) errors.push("职业技能不能重复。");
        if (state.class_skill_ids.some((id) => bg.skills.includes(id))) errors.push("职业技能与背景自动技能重复，请更换选择。");
        const legal = new Set(cls.skill_options);
        if (state.class_skill_ids.some((id) => !legal.has(id))) errors.push("选择中包含该职业不提供的技能。");
        const standardLanguages = new Set(standardLanguageIds());
        if (state.languages.length !== 3 || new Set(state.languages).size !== 3 || !state.languages.includes("common")) errors.push("语言需要通用语与另外两门语言。");
        else if (state.languages.some((id) => !standardLanguages.has(id))) errors.push("只能从标准语言中选择通用语和另外两门语言。");
        if (bg.tool_choice && !(bg.tool_choice.options || []).some((option) => option.id === state.background_tool_id)) errors.push("请从所选背景的选项中完成工具熟练选择。");
        if (!bg.tool_choice && state.background_tool_id) errors.push("当前背景没有额外工具选择。");
      }
    }
    if (step === 3) {
      if (!state.name.trim() || !state.species_id || !state.class_id || !state.background_id) errors.push("基础步骤尚未完成。");
      for (let index = 0; index < 3; index += 1) {
        const stepErrors = validateStep(index);
        if (stepErrors.length) errors.push("第 " + (index + 1) + " 步：" + stepErrors[0]);
      }
      const cls = dataFor("classes", state.class_id);
      (cls && cls.level_1_choices || []).forEach((choice) => {
        const selected = state.class_feature_selections[choice.id];
        if (choice.type === "skills") {
          const values = Array.isArray(selected) ? selected : [];
          if (values.length !== choice.count || new Set(values).size !== values.length || values.some((id) => !selectedSkills().includes(id))) errors.push("请完成职业特性选择：" + choice.name + "。");
        } else if (!(choice.options || []).some((option) => option.id === selected)) {
          errors.push("请完成职业特性选择：" + choice.name + "。");
        } else if (choice.id === "rogue_language" && chosenLanguages().includes(selected)) {
          errors.push("游荡者额外语言不能与已选择的语言重复。");
        }
      });
    }
    return errors;
  }

  function gotoStep(step) {
    const target = Math.max(0, Math.min(3, step));
    if (target > state.step) {
      for (let index = 0; index < target; index += 1) {
        const errors = validateStep(index);
        if (errors.length) {
          if (state.step !== index) { state.step = index; saveDraft(); renderStep(); }
          showErrors(errors);
          announce("请先完成" + STEP_NAMES[index], true);
          return;
        }
      }
    }
    state.step = target;
    saveDraft();
    renderStep();
    announce("");
    const shell = $("#wizard-shell");
    if (shell && window.matchMedia("(max-width: 720px)").matches) shell.scrollIntoView({behavior: "smooth", block: "start"});
  }

  function buildPayload() {
    const bg = dataFor("backgrounds", state.background_id);
    return {
      owner_id: state.owner_id,
      name: state.name.trim(),
      rule_set: "2024",
      level: 1,
      species_id: state.species_id,
      lineage_id: state.lineage_id,
      class_id: state.class_id,
      subclass_id: null,
      background_id: state.background_id,
      ability_generation: JSON.parse(JSON.stringify(state.ability_generation)),
      background_boosts: {...state.background_boosts},
      choices: {
        species: {...state.species_choices},
        class_skill_ids: state.class_skill_ids.slice(),
        languages: chosenLanguages(),
        background_tool_id: state.background_tool_id,
        origin_feat_id: bg ? bg.origin_feat_id : "",
        class_feature_selections: {...state.class_feature_selections},
      },
    };
  }

  function humanizeError(error) {
    if (!error || typeof error !== "object") return "角色创建失败，请重试。";
    if (Array.isArray(error.fields) && error.fields.length) return error.fields.map((item) => item.message || item.field).join(" ");
    return error.message || "角色创建失败，请重试。";
  }

  async function createCharacter() {
    const errors = validateStep(3);
    if (errors.length) {
      showErrors(errors);
      announce("创建前还有未完成项", true);
      return;
    }
    const payload = buildPayload();
    const signature = JSON.stringify(payload);
    if (state.created_character_id && state.submission_signature === signature) {
      await viewSavedCharacter(state.created_character_id);
      successDialog.showModal();
      return;
    }
    if (state.submission_signature === signature && state.submission_key) {
      lastSubmittedSignature = signature;
      lastIdempotencyKey = state.submission_key;
    } else if (signature !== lastSubmittedSignature) {
      lastSubmittedSignature = signature;
      lastIdempotencyKey = window.crypto && crypto.randomUUID ? crypto.randomUUID() : "create-" + Date.now() + "-" + Math.random().toString(36).slice(2);
    }
    state.submission_signature = signature;
    state.submission_key = lastIdempotencyKey;
    saveDraft();
    isSubmitting = true;
    renderNavigation();
    showErrors([]);
    announce("正在校验规则并保存角色…");
    try {
      const response = await fetch("/api/v1/characters", {
        method: "POST",
        headers: {"Content-Type": "application/json", "Idempotency-Key": lastIdempotencyKey},
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) {
        announce(humanizeError(result.error), true);
        if (response.status === 422) showErrors((result.error.fields || []).map((item) => (item.field ? item.field + "：" : "") + item.message));
        return;
      }
      const character = result.character;
      lastCreatedCharacterId = character.id;
      state.created_character_id = character.id;
      saveDraft();
      renderSuccess(character);
      if (typeof successDialog.showModal === "function") successDialog.showModal();
      else successDialog.setAttribute("open", "open");
      announce("角色已保存到 SQLite 数据库。");
    } catch (error) {
      announce("无法连接角色服务。请确认 Flask 正在运行，然后重试。", true);
    } finally {
      isSubmitting = false;
      renderNavigation();
    }
  }

  function renderSuccess(character) {
    const content = $("#success-content");
    content.replaceChildren();
    content.append(element("div", "success-icon", "✓"));
    content.append(element("div", "eyebrow", "角色已创建"));
    content.append(element("h2", "", character.name));
    const classData = dataFor("classes", character.class_id);
    const speciesData = dataFor("species", character.species_id);
    const bg = dataFor("backgrounds", character.background_id);
    content.append(element("p", "muted", [speciesData && speciesData.name, classData && classData.name, bg && bg.name, "1 级"].filter(Boolean).join(" · ")));
    const stats = element("div", "success-stats");
    [["HP", character.derived.hit_points.maximum], ["AC", character.derived.armor_class], ["先攻", signed(character.derived.initiative)], ["熟练", signed(character.derived.proficiency_bonus)]].forEach(([label, value]) => {
      const item = element("div", "stat");
      item.append(element("span", "stat-label", label), element("strong", "stat-value", value));
      stats.append(item);
    });
    content.append(stats);
    const viewButton = $("#view-character");
    viewButton.onclick = () => viewSavedCharacter(character.id);
  }

  async function viewSavedCharacter(id) {
    try {
      const response = await fetch("/api/v1/characters/" + encodeURIComponent(id));
      const result = await response.json();
      if (!response.ok) throw new Error(humanizeError(result.error));
      const character = result.character;
      const content = $("#success-content");
      content.replaceChildren(element("h2", "", character.name));
      const species = character.derived.species;
      content.append(element("p", "muted", [character.rules_snapshot.species.name, species.lineage_name, sizeName(species.size), "速度 " + species.speed + " 尺"].filter(Boolean).join(" · ")));
      content.append(element("p", "muted", species.traits.join("、")));
      const abilities = element("div", "review-grid");
      ABILITIES.forEach(([key, label]) => {
        const item = element("div", "review-item");
        item.append(element("span", "muted", label), element("strong", "", String(character.final_ability_scores[key])));
        abilities.append(item);
      });
      content.append(abilities);
      if (character.derived.calculation_trace) content.append(window.calculationDetails(character.derived));
      content.append(element("p", "muted", "HP " + character.derived.hit_points.maximum + " · AC " + character.derived.armor_class + " · 先攻 " + signed(character.derived.initiative)));
    } catch (_) {
      announce("无法从数据库读取角色。", true);
    }
  }

  function startNewCharacter() {
    state = defaultState();
    localStorage.removeItem(DRAFT_KEY);
    lastCreatedCharacterId = "";
    if (typeof successDialog.close === "function") successDialog.close();
    saveDraft();
    renderStep();
    announce("已开始新的角色创建。");
  }

  $$('button[data-step]').forEach((node) => node.addEventListener("click", () => gotoStep(Number(node.dataset.step))));
  if (prevButton) prevButton.addEventListener("click", () => gotoStep(state.step - 1));
  if (nextButton) nextButton.addEventListener("click", () => gotoStep(state.step + 1));
  if (createButton) createButton.addEventListener("click", createCharacter);
  const clearDraft = $("#reset-draft");
  if (clearDraft) clearDraft.addEventListener("click", () => {
    if (window.confirm("清空当前草稿？已创建的角色不受影响。")) startNewCharacter();
  });
  const dialogConfirm = $("#dialog-confirm");
  if (dialogConfirm) dialogConfirm.addEventListener("click", () => {
    if (dialogSelection && activeDialogApply) activeDialogApply(dialogSelection);
    if (typeof optionDialog.close === "function") optionDialog.close();
    else optionDialog.removeAttribute("open");
  });
  ["#dialog-cancel", "#dialog-close"].forEach((selector) => {
    const node = $(selector);
    if (node) node.addEventListener("click", () => {
      if (typeof optionDialog.close === "function") optionDialog.close();
      else optionDialog.removeAttribute("open");
    });
  });
  ["#close-success", "#new-character"].forEach((selector) => {
    const node = $(selector);
    if (node) node.addEventListener("click", () => {
      if (selector === "#new-character") startNewCharacter();
      else if (typeof successDialog.close === "function") successDialog.close();
    });
  });

  saveDraft();
  renderStep();
})();
