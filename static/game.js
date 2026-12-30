(() => {
  "use strict";

  const data = window.DUNGEON_GAME_DATA || { locations: [] };
  const body = document.body;
  const characterId = body.dataset.characterId || "unknown";
  const legacyStorageKey = "dungeon-walker-game-demo-v1-" + characterId;
  const preferencesKey = "dungeon-walker-game-ui-v1-" + characterId;
  const bootstrap = readJson("game-bootstrap");
  const bootstrapCharacter = bootstrap.character || {};
  const bootstrapStats = bootstrapCharacter.derived || {};
  const bootstrapHp = bootstrapStats.hit_points || {};
  const maxLevel = Number(bootstrapCharacter.experience?.max_level) || 3;
  const locations = Object.fromEntries((data.locations || []).map((item) => [item.id, item]));
  const els = {
    buttons: Array.from(document.querySelectorAll(".feature-button")),
    panel: document.getElementById("feature-panel"),
    panelTitle: document.getElementById("feature-panel-title"),
    panelContent: document.getElementById("feature-panel-content"),
    panelClose: document.getElementById("feature-panel-close"),
    adventurePanel: document.querySelector(".adventure-panel"),
    adventureView: document.getElementById("adventure-view"),
    placeholder: document.getElementById("feature-placeholder"),
    featureTitle: document.getElementById("feature-title"),
    featureDescription: document.getElementById("feature-description"),
    featureContent: document.getElementById("feature-content"),
    characterPanel: document.getElementById("character-panel"),
    characterToggle: document.querySelector(".mobile-character"),
    more: document.querySelector(".more-button"),
    log: document.querySelector('[role="log"]'),
    filter: document.getElementById("log-filter"),
    detail: document.getElementById("log-detail-toggle"),
    newLog: document.getElementById("new-log-indicator"),
    start: document.getElementById("start-exploration"),
    controls: document.getElementById("exploration-controls"),
    status: document.getElementById("exploration-status"),
    statusTitle: document.getElementById("exploration-status-title"),
    statusDetail: document.getElementById("exploration-status-detail"),
    progress: document.getElementById("exploration-progress"),
    percent: document.getElementById("exploration-percent"),
    sceneTitle: document.getElementById("scene-title"),
    sceneDescription: document.getElementById("scene-description"),
    sceneTime: document.getElementById("scene-time"),
    toast: document.getElementById("game-toast"),
    dialog: document.getElementById("game-dialog"),
    dialogTitle: document.getElementById("game-dialog-title"),
    dialogMessage: document.getElementById("game-dialog-message"),
    dialogConfirm: document.querySelector(".dialog-confirm"),
    dialogCancel: document.querySelector(".dialog-cancel"),
    dropDialog: document.getElementById("drop-dialog"),
    logout: document.getElementById("logout-button"),
    returnButton: document.querySelector(".return-to-adventure"),
  };
  const copy = {
    shop: "查看当前地点的商品和可购买数量。可在下方兑换随身钱币。",
    income: "选择一项工作。技能检定成功后，报酬将存入随身钱包。",
    workshop: "选择配方，使用背包中的材料制作物品。已穿戴的装备不会被消耗。",
    bank: "选择要存取的数量。点击“全部”可填入这一组的全部数量。",
    tactics: "选择战术倾向，查看当前地点的对手并进行单人战斗。",
    rest: "在允许休息的地点恢复生命与伤势。",
    travel: "选择目的地，核对旅费和抵达时段后出发。",
    quests: "在当前地点接取任务。前往目标地点完成探索，再回到任务页领取奖励。",
    board: "查看全境和当前地点的公告。点击标题展开正文，时间按本地时区显示。",
    mail: "打开邮件查看正文。领取时，铜币存入钱包，物品放入背包。",
    party: "创建队伍，邀请角色或申请加入。队伍最多 4 人，队长离队时队伍解散。",
  };

  const preferences = loadUiPreferences();
  let state = initialState();
  let csrfToken = bootstrap.csrf_token || "";
  let serverReady = false;
  let actionPending = false;
  let syncPromise = null;
  let pendingConfirm = null;
  const pageCursors = { mail: [], board: [] };
  let openMailId = null;
  let panelReturnView = "home";
  let bagSortMode = "category";
  let toastTimer = null;

  function readJson(id) {
    try {
      return JSON.parse(document.getElementById(id)?.textContent || "{}");
    } catch (_) {
      return {};
    }
  }

  function loadUiPreferences() {
    try {
      // Old demo saves may contain fabricated game facts. Remove them without importing their values.
      localStorage.removeItem(legacyStorageKey);
      const saved = JSON.parse(localStorage.getItem(preferencesKey) || "{}");
      return {
        activeView: typeof saved.activeView === "string" ? saved.activeView : "home",
        mechanismDetailsVisible: saved.mechanismDetailsVisible === true,
        logFilter: typeof saved.logFilter === "string" ? saved.logFilter : "all",
      };
    } catch (_) {
      return { activeView: "home", mechanismDetailsVisible: false, logFilter: "all" };
    }
  }

  function initialState() {
    const maximum = Number(bootstrapHp.maximum) || 1;
    const currentHp = Number(bootstrapHp.current);
    return {
      activeView: preferences.activeView,
      mechanismDetailsVisible: preferences.mechanismDetailsVisible,
      unreadLog: false,
      stateVersion: null,
      copperTotal: null,
      nextLogCursor: 0,
      currentLocationId: "camp",
      currentLocationName: "冒险者营地",
      timeOfDay: "day",
      character: {
        level: Number(bootstrapCharacter.level) || 1,
        experience: Number(bootstrapCharacter.experience_points) || 0,
        hpCurrent: Number.isFinite(currentHp) ? currentHp : maximum,
        hpMaximum: maximum,
        injuries: 0,
        tactic: "balanced",
      },
      logs: [],
      exploration: null,
    };
  }

  function save() {
    try {
      localStorage.setItem(preferencesKey, JSON.stringify({
        activeView: state.activeView,
        mechanismDetailsVisible: state.mechanismDetailsVisible,
        logFilter: els.filter?.value || "all",
      }));
    } catch (_) {}
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    }[char]));
  }

  function timeText(value) {
    try {
      return new Date(value || Date.now()).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
    } catch (_) {
      return "";
    }
  }

  function currentLocation() {
    const place = locations[state.currentLocationId] || {};
    return {
      ...place,
      id: state.currentLocationId,
      name: state.currentLocationName || place.name || state.currentLocationId,
      description: place.description || "当前地点的说明尚未配置。",
    };
  }

  function showToast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.classList.add("visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => els.toast.classList.remove("visible"), 3600);
  }

  class ApiError extends Error {
    constructor(code, message, status = 0) {
      super(message);
      this.name = "ApiError";
      this.code = code;
      this.status = status;
    }
  }

  function delay(milliseconds) {
    return new Promise((resolve) => window.setTimeout(resolve, milliseconds));
  }

  async function apiRequest(path, options = {}) {
    const method = options.method || "GET";
    const headers = { Accept: "application/json" };
    const requestOptions = { method, credentials: "same-origin", headers };
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      requestOptions.body = JSON.stringify(options.body);
    }
    if (method !== "GET") headers["X-CSRF-Token"] = csrfToken;
    if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      requestOptions.signal = controller.signal;
      const timeout = window.setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(path, requestOptions);
        let result = null;
        try {
          result = await response.json();
        } catch (_) {}
        if (!response.ok) {
          throw new ApiError(
            result?.error?.code || "HTTP_ERROR",
            result?.error?.message || `服务端请求失败（${response.status}）`,
            response.status,
          );
        }
        if (!result || typeof result !== "object") {
          throw new ApiError("INVALID_RESPONSE", "服务端返回的数据无法读取", response.status);
        }
        return result;
      } catch (error) {
        if (error instanceof ApiError) throw error;
        if (attempt === 0) {
          await delay(250);
          continue;
        }
        throw new ApiError("NETWORK_ERROR", "网络请求未能确认，正在尝试重新读取服务端状态。");
      } finally {
        window.clearTimeout(timeout);
      }
    }
    throw new ApiError("NETWORK_ERROR", "网络请求失败。");
  }

  function mapLog(log) {
    const detail = log.detail && typeof log.detail === "object" ? log.detail : {};
    const allowedTypes = new Set(["story", "system", "rumor", "combat", "reward", "warning"]);
    const type = allowedTypes.has(detail.result_type)
      ? detail.result_type
      : allowedTypes.has(log.event_type) ? log.event_type : "system";
    return {
      id: log.id,
      type,
      message: log.message,
      detail,
      createdAt: log.created_at,
      locationId: log.location_id,
    };
  }

  function logDetailText(log) {
    const detail = log.detail;
    if (!detail || typeof detail !== "object") return typeof detail === "string" ? detail : "";
    if (detail.action === "exploration.start") {
      return `获得 ${detail.experience_awarded} XP · 受到 ${detail.damage_taken} 点伤害 · 伤势 ${detail.injuries_after}`;
    }
    if (detail.action === "rest.start") {
      return `恢复 ${detail.hp_restored} 点生命 · 伤势 ${detail.injuries_after} · ${detail.time_of_day === "day" ? "白昼" : "入夜"}`;
    }
    if (detail.action === "inventory.use") {
      return `生命值 ${detail.hp_before} → ${detail.hp_after} · 本组剩余 ${detail.quantity_remaining_text ?? detail.quantity_remaining} 件`;
    }
    if (detail.action === "travel.move") {
      return `旅行 ${detail.travel_minutes} 分钟 · ${exactValue(detail, "cost_copper")} 铜币 · ${detail.time_of_day === "day" ? "白昼" : "入夜"}`;
    }
    if (detail.action === "income.start") {
      const skill = bootstrap.skill_names?.[detail.skill_id] || "技能";
      const bonus = exactValue(detail, "bonus");
      const modifier = bonus.startsWith("-") ? "− " + bonus.slice(1) : "+ " + bonus;
      return `${skill}检定 d20（${detail.die}）${modifier} · 难度 ${exactValue(detail, "dc")}`;
    }
    if (detail.balance_after != null) {
      return `结算后余额 ${detail.balance_after_text ?? detail.balance_after} 铜币`;
    }
    return "";
  }

  function renderLogs() {
    if (!els.log) return;
    const filter = els.filter?.value || "all";
    els.log.replaceChildren();
    const visibleLogs = state.logs.filter((item) => filter === "all" || item.type === filter);
    visibleLogs.forEach((item) => {
      const node = document.createElement("p");
      node.className = "log-" + item.type;
      const detail = logDetailText(item);
      node.innerHTML = '<span class="log-time">' + escapeHtml(timeText(item.createdAt)) + "</span>"
        + escapeHtml(item.message)
        + (detail ? '<span class="log-detail" ' + (state.mechanismDetailsVisible ? "" : "hidden") + ">" + escapeHtml(detail) + "</span>" : "");
      els.log.append(node);
    });
    if (!visibleLogs.length) {
      const empty = document.createElement("p");
      empty.className = "log-empty";
      empty.textContent = state.logs.length ? "当前筛选下没有记录。" : "还没有冒险记录。完成探索、休息或旅行后，记录会显示在这里。";
      els.log.append(empty);
    }
    els.newLog.hidden = !state.unreadLog;
  }

  function markRead() {
    state.unreadLog = false;
    save();
    if (els.newLog) els.newLog.hidden = true;
  }

  function experienceLimit(level) {
    const thresholds = { 1: 300, 2: 900, 3: 2699 };
    return level >= maxLevel ? (thresholds[maxLevel] || 2699) : (thresholds[level] || 2699);
  }

  function renderSidebar() {
    if (state.equipment) {
      const values = {
        ac: state.armorClass,
        armor: state.equipment.armor?.name ?? "无护甲",
        shield: state.equipment.shield?.name ?? "无",
      };
      document.querySelectorAll("[data-equipped]").forEach((node) => {
        node.textContent = values[node.dataset.equipped];
      });
    }
    document.querySelectorAll(".character-wounds-value").forEach((item) => {
      item.textContent = String(state.character.injuries);
    });
    const level = document.getElementById("sidebar-level");
    if (level) level.textContent = "Lv. " + state.character.level;
    const hp = document.getElementById("sidebar-hp");
    if (hp) {
      hp.value = state.character.hpCurrent;
      hp.max = state.character.hpMaximum;
    }
    document.querySelectorAll(".health strong, #mobile-hp").forEach((item) => {
      item.textContent = state.character.hpCurrent + " / " + state.character.hpMaximum;
    });
    const threshold = experienceLimit(state.character.level);
    const xp = document.getElementById("sidebar-experience");
    if (xp) {
      xp.value = Math.min(state.character.experience, threshold);
      xp.max = threshold;
    }
    const xpText = document.getElementById("sidebar-experience-text");
    if (xpText) xpText.textContent = state.character.experience + " / " + threshold;
    const xpNote = document.getElementById("sidebar-experience-note");
    if (xpNote) {
      if (state.character.level >= maxLevel && state.character.experience >= threshold) {
        xpNote.textContent = "等级和经验均已达到当前上限";
      } else if (state.character.level >= maxLevel) {
        xpNote.textContent = "等级已达上限，仍可获得 " + Math.max(0, threshold - state.character.experience) + " XP";
      } else {
        const nextThreshold = state.character.level === 1 ? 300 : 900;
        xpNote.textContent = "还需 " + Math.max(0, nextThreshold - state.character.experience) + " XP 升至 Lv. " + (state.character.level + 1);
      }
    }
    const coins = state.copperTotal === null ? "—" : state.copperTotal + " 铜币";
    document.querySelectorAll("#sidebar-currency").forEach((label) => { label.textContent = coins; });
    const balance = els.panelContent.querySelector(".bag-summary strong");
    if (balance) balance.textContent = "随身钱币 " + coins;
    const place = document.getElementById("sidebar-location");
    if (place) place.textContent = currentLocation().name;
  }

  function renderScene() {
    const place = currentLocation();
    els.sceneTitle.innerHTML = '<svg class="game-icon" aria-hidden="true"><use href="#camp"></use></svg>' + escapeHtml(place.name);
    els.sceneDescription.textContent = place.description;
    els.sceneTime.innerHTML = '<svg class="game-icon" aria-hidden="true"><use href="#rest"></use></svg>'
      + (state.timeOfDay === "day" ? "白昼" : "入夜");
    const heading = document.querySelector(".exploration-controls h3");
    const description = document.querySelector(".exploration-controls p");
    if (heading) heading.textContent = "探索 " + place.name;
    if (description) {
      const levelText = place.level ? "地区等级 " + place.level + " · 风险 " + place.risk + " · " : "";
      description.textContent = levelText + "探索结果由服务端结算并写入日志。";
    }
  }

  function renderStatus() {
    const expedition = state.exploration;
    els.start.disabled = !serverReady || actionPending || state.character.hpCurrent <= 0;
    els.start.textContent = state.character.hpCurrent <= 0
      ? "生命值不足"
      : actionPending && expedition?.status === "running" ? "探索结算中…" : "开始探索";
    if (!expedition) {
      els.status.hidden = true;
      return;
    }
    els.status.hidden = false;
    if (expedition.status === "complete") {
      els.statusTitle.textContent = "探索完成";
      els.statusDetail.textContent = expedition.message || "结果已写入服务端日志。";
      els.progress.value = 100;
      els.percent.textContent = "100%";
      return;
    }
    els.statusTitle.textContent = "正在结算探索";
    els.statusDetail.textContent = "正在向服务端提交探索请求";
    els.progress.value = 50;
    els.percent.textContent = "…";
  }

  function updateNavigation() {
    els.buttons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.feature === state.activeView));
    });
  }

  function action(label, name, id) {
    return '<button type="button" class="action-button" data-action="' + escapeHtml(name) + '" data-id="' + escapeHtml(id || "") + '">' + label + "</button>";
  }

  function section(title, html) {
    const node = document.createElement("section");
    node.className = "feature-section";
    node.innerHTML = "<h3>" + escapeHtml(title) + "</h3>" + html;
    return node;
  }

  function setServerButtonsDisabled() {
    const selector = '.bag-drop, .bag-use, .bag-equip, .bag-sort button, [data-action="short-rest"], [data-action="long-rest"], [data-action="tactic"], [data-action="battle-start"], [data-action="battle-attack"]';
    document.querySelectorAll(selector).forEach((button) => {
      button.disabled = !serverReady || actionPending
        || (button.classList.contains("bag-use") && state.character.hpCurrent >= state.character.hpMaximum);
    });
    if (actionPending) {
      els.featureContent.querySelectorAll(".bank-view button, .bank-view input, .economy-view button").forEach((control) => {
        control.disabled = true;
      });
    }
  }

  function renderRest(container) {
    container.append(section(
      "恢复生命",
      '<p>短休恢复 25% 生命值，长休恢复全部生命值并减少一次伤势。规则由服务端执行。</p>'
        + '<div class="action-row">' + action("短休", "short-rest") + action("长休", "long-rest") + "</div>",
    ));
    container.addEventListener("click", handleAction);
  }

  function renderTactics(container) {
    const choices = [
      ["careful", "谨慎", "选择谨慎倾向"],
      ["balanced", "均衡", "选择均衡倾向"],
      ["aggressive", "激进", "选择激进倾向"],
    ];
    container.append(section("战斗倾向", choices.map((item) => (
      '<button class="choice-button ' + (state.character.tactic === item[0] ? "selected" : "")
        + '" data-action="tactic" data-id="' + item[0] + '"><strong>' + item[1]
        + '</strong><span>' + item[2] + "</span></button>"
    )).join("")));
    container.addEventListener("click", handleAction);
    renderBattlePanel(container);
  }

  function battleHpText(participant) {
    return participant.hp_current + " / " + participant.hp_maximum;
  }

  function battleStrikeSummary(strike, participants) {
    const actor = participants[strike.actor]?.name || "参战者";
    const target = participants[strike.target]?.name || "目标";
    const roll = "d20 " + strike.die + " + " + strike.attack_bonus + " = " + strike.total;
    if (!strike.hit) return actor + "攻击" + target + "，" + roll + "，未命中（护甲 " + strike.armor_class + "）。";
    return actor + "攻击" + target + "，" + roll + "，命中（护甲 " + strike.armor_class + "），伤害骰 "
      + strike.damage_roll + " / d" + strike.damage_die + " " + strike.damage_type
      + (strike.resisted ? "（抗性生效）" : "") + "，实际伤害 "
      + strike.damage + "，临时生命吸收 " + strike.absorbed + "，生命减少 " + strike.hp_lost + "。";
  }

  function renderBattlePanel(container) {
    const view = document.createElement("div");
    view.className = "battle-view";
    view.innerHTML = '<div class="bank-toolbar"><span role="status">正在读取战斗信息…</span><button class="action-button" type="button">刷新</button></div>';
    container.append(view);
    const status = view.querySelector('[role="status"]');
    const refresh = view.querySelector("button");
    let battlePage = null;
    let loadReportPage = null;

    async function loadBattle() {
      if (!serverReady || actionPending) {
        status.textContent = actionPending ? "操作正在提交…" : "冒险状态尚未同步，请稍后刷新。";
        return;
      }
      refresh.disabled = true;
      try {
        const page = await apiRequest("/api/v1/game/" + encodeURIComponent(characterId) + "/battle");
        if (!view.isConnected || actionPending) return;
        if (page.state_version !== state.stateVersion) {
          status.textContent = "角色状态有变化，正在同步…";
          await syncServerState();
          if (view.isConnected) status.textContent = "战斗信息已变化，请刷新。";
          return;
        }
        battlePage = page;
        status.textContent = currentLocation().name + " · 服务端战斗规则";
        view.querySelectorAll(".battle-content").forEach((node) => node.remove());
        const content = document.createElement("div");
        content.className = "battle-content";
        const battle = page.battle;
        loadReportPage = null;
        if (battle && battle.status === "active") {
          const player = battle.participants.player;
          const npc = battle.participants.npc;
          const panel = section(
            "当前战斗",
            "<p>第 " + battle.round + " 回合 · "
              + (battle.turn === "player" ? "轮到你行动" : "等待服务端结算") + "</p>"
              + '<div class="battle-participants">'
              + '<div class="battle-card"><strong>' + escapeHtml(player.name) + "</strong><span>生命值 "
              + battleHpText(player) + "</span></div>"
              + '<div class="battle-card"><strong>' + escapeHtml(npc.name) + "</strong><span>生命值 "
              + battleHpText(npc) + " · 护甲 " + npc.armor_class + "</span></div>"
              + '<div class="action-row"><button type="button" class="action-button battle-attack" data-action="battle-attack">普通攻击</button></div>',
          );
          const attack = panel.querySelector(".battle-attack");
          attack.disabled = battle.turn !== "player";
          content.append(panel);
        } else if (battle) {
          const player = battle.participants.player;
          const npc = battle.participants.npc;
          content.append(section(
            battle.status === "won" ? "战斗胜利" : "战斗结束",
            "<p>" + (battle.status === "won" ? "你击败了" : "你被击败了")
              + escapeHtml(npc.name) + "。</p>"
              + '<div class="battle-participants">'
              + '<div class="battle-card"><strong>' + escapeHtml(player.name) + "</strong><span>生命值 "
              + battleHpText(player) + "</span></div>"
              + '<div class="battle-card"><strong>' + escapeHtml(npc.name) + "</strong><span>生命值 "
              + battleHpText(npc) + "</span></div></div>",
          ));
        }
        if (battle) {
          const reportPanel = section(
            "战斗战报",
            '<p class="battle-report-status" role="status">点击读取后查看每次攻击和反击。</p>'
              + '<ol class="battle-report-list"></ol>'
              + '<button type="button" class="action-button" data-action="battle-report">读取战报</button>',
          );
          const reportStatus = reportPanel.querySelector(".battle-report-status");
          const reportList = reportPanel.querySelector(".battle-report-list");
          const reportButton = reportPanel.querySelector('[data-action="battle-report"]');
          loadReportPage = async (button) => {
            if (!reportPanel.isConnected || reportButton.disabled) return;
            const cursor = button.dataset.before;
            const query = "?limit=20" + (cursor ? "&before=" + encodeURIComponent(cursor) : "");
            reportButton.disabled = true;
            reportStatus.textContent = "正在读取战斗事件…";
            try {
              const report = await apiRequest(
                "/api/v1/game/" + encodeURIComponent(characterId) + "/battle/"
                  + encodeURIComponent(battle.battle_id) + "/report" + query,
              );
              if (!reportPanel.isConnected || battlePage?.battle?.battle_id !== battle.battle_id) return;
              report.events.forEach((event) => {
                const item = document.createElement("li");
                item.className = "battle-report-event";
                const heading = document.createElement("strong");
                heading.textContent = "事件 " + event.version + " · " + timeText(event.created_at);
                item.append(heading);
                const detail = document.createElement("span");
                const strikes = Array.isArray(event.detail?.strikes) ? event.detail.strikes : [];
                detail.textContent = strikes.length
                  ? strikes.map((strike) => battleStrikeSummary(strike, battle.participants)).join(" ")
                  : (event.detail?.message || (event.action === "battle.start" ? "战斗开始。" : "战斗事件。"));
                item.append(detail);
                reportList.append(item);
              });
              reportStatus.textContent = report.events.length
                ? (report.next_cursor ? "当前显示较新的事件，可继续加载更早记录。" : "已显示全部战斗事件。")
                : "这场战斗还没有事件记录。";
              reportButton.hidden = !report.next_cursor;
              reportButton.textContent = "加载更早战报";
              if (report.next_cursor) reportButton.dataset.before = report.next_cursor;
              else delete reportButton.dataset.before;
            } catch (error) {
              if (reportPanel.isConnected) reportStatus.textContent = error.message || "战报读取失败，请重试。";
            } finally {
              if (reportPanel.isConnected) reportButton.disabled = false;
            }
          };
          content.append(reportPanel);
        }
        const encounterPanel = section("可发起的战斗", '<div class="table-list"></div>');
        const list = encounterPanel.querySelector(".table-list");
        page.encounters.forEach((encounter) => {
          const row = document.createElement("div");
          row.className = "table-row";
          row.innerHTML = '<div><strong>' + escapeHtml(encounter.name) + "</strong>"
            + "<span>生命值 " + encounter.hp + " · 护甲 " + encounter.armor_class
            + " · 伤害 d" + encounter.player_damage_die + "</span></div>"
            + '<button type="button" class="action-button battle-start" data-action="battle-start" data-encounter-id="'
            + escapeHtml(encounter.encounter_id) + '" data-encounter-version="'
            + escapeHtml(encounter.encounter_version) + '">开始战斗</button>';
          list.append(row);
        });
        if (!page.encounters.length) list.textContent = "当前地点暂无可发起的战斗。";
        content.append(encounterPanel);
        view.append(content);
      } catch (error) {
        if (view.isConnected) status.textContent = error.message || "战斗信息读取失败，请刷新重试。";
      } finally {
        refresh.disabled = actionPending;
      }
    }

    refresh.addEventListener("click", () => {
      void syncServerState().catch(() => {}).then(() => {
        if (view.isConnected) void loadBattle();
      });
    });
    view.addEventListener("click", (event) => {
      const button = event.target.closest("[data-action]");
      if (!button || actionPending || !serverReady) return;
      if (button.dataset.action === "battle-report") {
        if (loadReportPage) void loadReportPage(button);
      } else if (button.dataset.action === "battle-start") {
        const encounter = battlePage?.encounters.find((item) => item.encounter_id === button.dataset.encounterId);
        if (!encounter || state.stateVersion == null) return;
        confirmAction(
          { action: "battle.start", payload: {
            encounter_id: encounter.encounter_id, encounter_version: encounter.encounter_version,
          }, version: state.stateVersion },
          "确认战斗", "与" + encounter.name + "开始战斗。战斗中需要逐回合提交普通攻击。",
        );
      } else if (button.dataset.action === "battle-attack") {
        const battle = battlePage?.battle;
        if (!battle || battle.status !== "active" || battle.turn !== "player") return;
        void submitGameAction("battle.attack", {
          battle_id: battle.battle_id, battle_version: battle.battle_version,
        });
      }
    });
    void loadBattle();
  }

  function travelRow(route, version) {
    const cost = exactValue(route, "cost_copper");
    if (route.from_location_id !== state.currentLocationId || !route.destination_id || !route.destination_name
        || !route.travel_version || !Number.isSafeInteger(route.minimum_level) || route.minimum_level < 1
        || !Number.isSafeInteger(route.travel_minutes) || route.travel_minutes < 0
        || !["day", "night"].includes(route.arrival_time_of_day)
        || !/^\d+$/.test(cost) || state.copperTotal == null) {
      throw new Error("旅行信息不完整，请刷新路线。");
    }
    const after = BigInt(state.copperTotal) - BigInt(cost);
    const arrival = route.arrival_time_of_day === "day" ? "白昼" : "入夜";
    const timing = `耗时 ${route.travel_minutes} 分钟，预计${arrival}抵达`;
    const balance = after < 0n ? `还差 ${-after} 铜币` : `预计剩余 ${after} 铜币`;
    const payment = `旅费 ${cost} 铜币，${balance}`;
    const detail = [route.region, "最低等级 " + route.minimum_level, timing].filter(Boolean).join(" · ");
    const row = document.createElement("div");
    row.className = "table-row";
    row.innerHTML = `<div><strong>${escapeHtml(route.destination_name)}</strong>
      <span>${escapeHtml(detail)}</span><span>${escapeHtml(payment)}</span></div>
      <button type="button" class="action-button">旅行</button>`;
    const button = row.querySelector("button");
    if (state.character.level < route.minimum_level || after < 0n) {
      button.disabled = true;
      button.textContent = state.character.level < route.minimum_level ? "等级不足" : "余额不足";
    } else {
      button.addEventListener("click", () => {
        if (actionPending || !serverReady || !row.isConnected || version !== state.stateVersion) return;
        const payload = { destination_id: route.destination_id, travel_version: route.travel_version };
        confirmAction({ action: "travel.move", payload, version }, "确认旅行",
          `从${currentLocation().name}前往${route.destination_name}，${timing}。${payment}。`);
      });
    }
    return row;
  }

  function exactValue(entry, key) {
    return entry[key + "_text"] ?? String(entry[key]);
  }

  function renderExchange(view, catalog, version) {
    const { rates, exchange_version: exchangeVersion, exchange_wallet: wallet } = catalog;
    if (rates && !Object.keys(rates).length) return;
    const names = { gold: "金币", silver: "银币", copper: "铜币" };
    const units = Object.keys(names);
    const walletText = (coins) => units.map((unit) => coins[unit] + " " + names[unit]).join(" · ");
    if (typeof exchangeVersion !== "string" || !exchangeVersion || !wallet || rates?.copper !== 1
        || !units.every((unit) => Number.isSafeInteger(rates[unit]) && rates[unit] > 0)
        || rates.gold <= rates.silver || rates.silver <= 1 || rates.gold % rates.silver !== 0
        || !units.every((unit) => /^\d+$/.test(exactValue(wallet, unit)))) {
      throw new Error("兑换信息不完整，请刷新店铺。");
    }
    const coins = Object.fromEntries(units.map((unit) => [unit, BigInt(exactValue(wallet, unit))]));
    const total = units.reduce((sum, unit) => sum + coins[unit] * BigInt(rates[unit]), 0n);
    if (String(total) !== exactValue(wallet, "copper_total") || String(total) !== String(state.copperTotal)) {
      throw new Error("钱包信息已变化，请刷新店铺。");
    }
    const options = units.map((unit) => `<option value="${unit}">${names[unit]}</option>`).join("");
    const panel = section("兑换钱币", `
      <p>当前持有 ${walletText(coins)}</p>
      <p>每枚金币折合 ${escapeHtml(rates.gold)} 铜币，每枚银币折合 ${escapeHtml(rates.silver)} 铜币。只能整枚兑换，总额保持不变。</p>
      <form class="row-actions">
        <label>数量 <input name="quantity" inputmode="numeric" value="1" required></label>
        <select name="source" aria-label="原币种">${options}</select> 换成
        <select name="target" aria-label="目标币种">${options}</select>
        <button type="submit" class="action-button">兑换</button>
      </form>
      <p class="exchange-preview" aria-live="polite"></p>`);
    const form = panel.querySelector("form");
    const { source, target, quantity } = form.elements;
    const preview = panel.querySelector(".exchange-preview");
    const submit = form.querySelector("button");
    target.value = "silver";

    function updatePreview() {
      const from = source.value;
      const to = target.value;
      const text = quantity.value.trim();
      submit.disabled = true;
      try {
        if (from === to) throw new RangeError("请选择两种不同的币种。");
        if (coins[from] === 0n) throw new RangeError(`目前没有可兑换的${names[from]}。`);
        const count = stackQuantity(text, coins[from]);
        const value = BigInt(text) * BigInt(rates[from]);
        if (value % BigInt(rates[to]) !== 0n) {
          const step = BigInt(rates[to]) / BigInt(rates[from]);
          throw new RangeError(`每 ${step} 枚${names[from]}可换 1 枚${names[to]}，请输入 ${step} 的整数倍。`);
        }
        const received = value / BigInt(rates[to]);
        const after = { ...coins };
        after[from] -= BigInt(text);
        after[to] += received;
        preview.textContent = `${text} 枚${names[from]}可换 ${received} 枚${names[to]}。兑换后持有 ${walletText(after)}，总额仍为 ${total} 铜币。`;
        submit.disabled = actionPending || !serverReady;
        return { from_unit: from, to_unit: to, quantity: count, exchange_version: exchangeVersion };
      } catch (error) {
        preview.textContent = error.message;
        return null;
      }
    }

    form.addEventListener("input", updatePreview);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (actionPending || !serverReady || !view.isConnected) return;
      const payload = updatePreview();
      if (payload) confirmAction({ action: "currency.exchange", payload, version }, "确认兑换", preview.textContent);
    });
    updatePreview();
    view.append(panel);
  }

  function economyRow(feature, entry, version) {
    const form = document.createElement("form");
    form.className = "item-row";
    const isShop = feature === "shop";
    const isWorkshop = feature === "workshop";
    const label = isShop ? "购买" : isWorkshop ? "制作" : "开始工作";
    const materials = isWorkshop
      ? entry.ingredients.map((item) => item.name + " × " + exactValue(item, "quantity")).join("、") : "";
    let detail;
    let incomeMessage;
    if (isShop) {
      detail = `每件 ${exactValue(entry, "price_copper")} 铜币 · 还可购买 ${exactValue(entry, "remaining")} 件`;
    } else if (isWorkshop) {
      const time = entry.advance_time ? " · 完成后时段变化" : "";
      detail = `产出 ${exactValue(entry, "quantity")} 件 · 消耗${materials}和 ${exactValue(entry, "cost_copper")} 铜币${time}`;
    } else {
      if (!entry.activity_version || !Number.isInteger(entry.success_percent)
          || entry.success_percent < 0 || entry.success_percent > 100) {
        throw new Error("工作信息不完整，请刷新工作列表。");
      }
      const check = `${entry.skill}检定，成功率 ${entry.success_percent}%`;
      const reward = exactValue(entry, "reward_copper");
      const time = entry.advance_time ? "耗时 1 个时段" : "时段不变";
      detail = `${check} · 成功可得 ${reward} 铜币 · ${time}`;
      const timing = entry.advance_time ? "无论成败，都会推进一个时段。" : "完成后时段不变。";
      incomeMessage = `${check}。成功可得 ${reward} 铜币，失败无报酬。${timing}`;
    }
    form.innerHTML = `<div><strong>${escapeHtml(entry.name)}</strong><span>${escapeHtml(detail)}</span></div>
      <div class="row-actions">
        ${isShop ? '<label>数量 <input inputmode="numeric" value="1" required></label>' : ""}
        <button type="submit" class="action-button">${label}</button>
      </div>`;
    if (isShop && entry.remaining === 0) {
      form.querySelector(".row-actions").remove();
      return form;
    }
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (actionPending || !serverReady || !form.isConnected) return;
      if (isShop) {
        const text = form.querySelector("input").value.trim();
        try {
          const quantity = stackQuantity(text, exactValue(entry, "remaining"));
          if (!entry.offer_version || state.copperTotal == null) {
            showToast("缺少商品或余额信息，请刷新店铺。");
            return;
          }
          const unitPrice = exactValue(entry, "price_copper");
          const cost = BigInt(unitPrice) * BigInt(text);
          const after = BigInt(state.copperTotal) - cost;
          if (after < 0n) {
            showToast(`合计 ${cost} 铜币，还差 ${-after} 铜币。`);
            return;
          }
          const payload = { offer_id: entry.id, quantity, offer_version: entry.offer_version };
          confirmAction({ action: "shop.buy", payload, version }, "确认购买",
            `${entry.name} × ${text}，单价 ${unitPrice} 铜币，合计 ${cost} 铜币。购买后预计剩余 ${after} 铜币。`);
        } catch (error) {
          showToast(error.message);
        }
      } else if (isWorkshop) {
        if (!entry.recipe_version || state.copperTotal == null) {
          showToast("缺少配方或余额信息，请刷新工坊。");
          return;
        }
        const cost = BigInt(exactValue(entry, "cost_copper"));
        const after = BigInt(state.copperTotal) - cost;
        if (after < 0n) {
          showToast(`制作需要 ${cost} 铜币，还差 ${-after} 铜币。`);
          return;
        }
        const payload = { recipe_id: entry.id, recipe_version: entry.recipe_version };
        const timing = entry.advance_time ? "制作完成后会推进一个时段。" : "制作完成后时段不变。";
        confirmAction({ action: "craft.start", payload, version }, "确认制作",
          `消耗${materials}和 ${cost} 铜币，制作${entry.name} × ${exactValue(entry, "quantity")}。制作后预计剩余 ${after} 铜币。` + timing);
      } else {
        const payload = { activity_id: entry.id, activity_version: entry.activity_version };
        confirmAction({ action: "income.start", payload, version }, label + " · " + entry.name, incomeMessage);
      }
    });
    return form;
  }

  function questRow(quest, version) {
    const row = document.createElement("article");
    row.className = "quest-row";
    row.dataset.status = quest.status;
    const reward = exactValue(quest, "reward_copper");
    const goals = quest.objectives.map((goal) => (
      `探索${goal.location_name} · ${goal.progress} / ${goal.required} 次`
    ));
    const details = document.createElement("div");
    details.innerHTML = `<strong>${escapeHtml(quest.title)}</strong><span>${escapeHtml(quest.description)}</span>
      <ul>${goals.map((text) => "<li>" + escapeHtml(text) + "</li>").join("")}</ul>
      <small>${quest.status === "claimed" ? "已获得" : "奖励"} ${escapeHtml(reward)} 铜币</small>`;
    row.append(details);
    if (quest.status === "claimed") return row;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "action-button";
    row.append(button);
    if (quest.status === "active") {
      const here = quest.objectives.some((goal) => (
        goal.location_id === state.currentLocationId && goal.progress < goal.required
      ));
      button.textContent = here ? "去探索" : "查看路线";
      button.addEventListener("click", () => showView(here ? "explore" : "travel"));
    } else {
      const accept = quest.status === "available";
      button.textContent = accept ? "接取任务" : "领取奖励";
      button.addEventListener("click", () => {
        if (!row.isConnected || actionPending || !serverReady || version !== state.stateVersion) return;
        const payload = { quest_id: quest.quest_id };
        if (accept) payload.quest_version = quest.quest_version;
        const message = accept
          ? `接取「${quest.title}」？${goals.join("、")}。完成后可领取 ${reward} 铜币。`
          : `领取「${quest.title}」的 ${reward} 铜币奖励？奖励将存入随身钱包。`;
        confirmAction({ action: accept ? "quest.accept" : "quest.claim", payload, version }, button.textContent, message);
      });
    }
    return row;
  }

  function renderQuests(view, quests, version) {
    const groups = { complete: "待领奖", active: "进行中", available: "可接取", claimed: "已领取" };
    if (!quests.length) {
      view.append(section("任务", "<p>当前地点暂无可接取的任务，也没有已接取的任务。</p>"));
      return;
    }
    for (const [status, title] of Object.entries(groups)) {
      const entries = quests.filter((quest) => quest.status === status);
      if (!entries.length) continue;
      const panel = section(title, '<div class="table-list"></div>');
      const list = panel.querySelector(".table-list");
      entries.forEach((quest) => list.append(questRow(quest, version)));
      view.append(panel);
    }
  }

  function mailRow(mail, version, redraw) {
    const row = document.createElement("article");
    const unread = !mail.read_at;
    const expanded = !unread && mail.mail_id === openMailId;
    const attachments = mail.items.map((item) => `${item.name} × ${exactValue(item, "quantity")}`);
    if (mail.copper) attachments.unshift(exactValue(mail, "copper") + " 铜币");
    const summary = attachments.join("、");
    const stamp = new Date(mail.created_at).toLocaleString("zh-CN", { dateStyle: "short", timeStyle: "short" });
    const attachmentStatus = mail.claimed_at ? "附件已领取" : "附件待领取";
    row.className = unread ? "mail-row unread" : "mail-row";
    row.innerHTML = `<div><strong>${escapeHtml(mail.title)}</strong>
      <span>${unread ? "未读" : "已读"} · ${escapeHtml(stamp)}${summary ? " · " + attachmentStatus : ""}</span></div>
      <button type="button" class="action-button" aria-expanded="${expanded}">${expanded ? "收起" : "阅读"}</button>`;
    const current = () => row.isConnected && serverReady && !actionPending && version === state.stateVersion;
    row.querySelector("button").addEventListener("click", () => {
      if (!current()) return;
      openMailId = expanded ? null : mail.mail_id;
      if (unread) {
        void submitGameAction("mail.read", { mail_id: mail.mail_id });
      } else redraw();
    });
    if (expanded) {
      const body = document.createElement("div");
      body.className = "mail-body";
      body.innerHTML = `<p>${escapeHtml(mail.body)}</p>`;
      if (summary) {
        const label = document.createElement("span");
        label.textContent = "附件 · " + summary;
        body.append(label);
        if (!mail.claimed_at) {
          const claim = document.createElement("button");
          claim.type = "button";
          claim.className = "action-button";
          claim.textContent = "领取附件";
          claim.addEventListener("click", () => {
            if (!current()) return;
            confirmAction({ action: "mail.claim", payload: { mail_id: mail.mail_id }, version },
              "领取附件", `领取「${mail.title}」中的${summary}？背包容量或负重不足时，全部附件都会保留在邮件中。`);
          });
          body.append(claim);
        }
      }
      row.append(body);
    }
    return row;
  }

  function renderMail(view, page, version) {
    const panel = section("收件箱", '<div class="mail-list"></div>');
    const list = panel.querySelector(".mail-list");
    function redraw() {
      list.replaceChildren(...page.messages.map((mail) => mailRow(mail, version, redraw)));
      if (!page.messages.length) list.textContent = "暂无邮件。";
      list.querySelector(".mail-body")?.scrollIntoView({ block: "nearest" });
    }
    appendPagination(panel, "mail", page.next_cursor);
    view.append(panel);
    redraw();
  }

  function appendPagination(panel, feature, nextCursor) {
    const cursors = pageCursors[feature];
    if (!cursors.length && !nextCursor) return;
    const nav = document.createElement("div");
    nav.className = "action-row catalog-pagination";
    nav.innerHTML = `<button type="button" class="action-button">上一页</button>
      <span>第 ${cursors.length + 1} 页</span><button type="button" class="action-button">下一页</button>`;
    const [previous, next] = nav.querySelectorAll("button");
    previous.disabled = !cursors.length;
    next.disabled = !nextCursor;
    nav.addEventListener("click", (event) => {
      if (actionPending || !nav.isConnected) return;
      if (event.target === next) cursors.push(nextCursor);
      else if (event.target === previous) cursors.pop();
      else return;
      if (feature === "mail") openMailId = null;
      renderFeature(feature);
      els.placeholder.scrollTop = 0;
    });
    panel.append(nav);
  }

  function renderBoard(view, page) {
    const panel = section("系统公告", '<div class="table-list"></div>');
    const list = panel.querySelector(".table-list");
    const stamp = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });
    for (const notice of page.notices) {
      const row = document.createElement("details");
      row.className = "board-notice";
      const scope = notice.location_id === null ? "全境" : "本地";
      const published = stamp.format(new Date(notice.published_at));
      const expires = notice.expires_at ? " · 截至 " + stamp.format(new Date(notice.expires_at)) : "";
      row.innerHTML = `<summary><span>${scope}</span> ${escapeHtml(notice.title)}
        <small>发布于 ${published}${expires}</small></summary><p></p>`;
      row.querySelector("p").textContent = notice.body;
      list.append(row);
    }
    if (!page.notices.length) list.textContent = "暂无公告。";
    appendPagination(panel, "board", page.next_cursor);
    view.append(panel);
  }

  async function renderCatalog(container, feature) {
    const view = document.createElement("div");
    view.className = "economy-view";
    view.innerHTML = '<div class="bank-toolbar"><span role="status">正在读取…</span><button class="action-button" type="button">刷新</button></div>';
    container.append(view);
    const status = view.querySelector('[role="status"]');
    const refresh = view.querySelector("button");
    const version = state.stateVersion;
    refresh.addEventListener("click", async () => {
      refresh.disabled = true;
      if (feature === "board") pageCursors.board.length = 0;
      try {
        await syncServerState();
        if (view.isConnected) renderFeature(feature);
      } catch (_) {
        markServerUnavailable("冒险状态同步失败，请重试。");
      }
    });
    if (!serverReady || actionPending) {
      status.textContent = actionPending ? "操作正在提交…" : "冒险状态尚未同步，请稍后刷新。";
      return;
    }
    refresh.disabled = true;
    try {
      const resource = ["travel", "quests", "mail", "board"].includes(feature) ? feature : "economy";
      const cursors = pageCursors[feature];
      const query = cursors?.length ? "?before=" + encodeURIComponent(cursors[cursors.length - 1]) : "";
      const catalog = await apiRequest(`/api/v1/game/${encodeURIComponent(characterId)}/${resource}${query}`);
      if (!view.isConnected || actionPending) return;
      if (catalog.state_version !== version || version !== state.stateVersion) {
        status.textContent = "角色状态有变化，正在同步…";
        await syncServerState();
        if (view.isConnected) status.textContent = "目录与角色版本不一致，请刷新。";
        return;
      }
      status.textContent = currentLocation().name + " · 余额 " + state.copperTotal + " 铜币";
      if (feature === "mail") {
        status.textContent = `未读 ${catalog.unread_count} 封 · 余额 ${state.copperTotal} 铜币`;
        renderMail(view, catalog, version);
        return;
      }
      if (feature === "board") {
        status.textContent = `${currentLocation().name} · 本页 ${catalog.notices.length} 条`;
        renderBoard(view, catalog);
        return;
      }
      if (feature === "quests") {
        renderQuests(view, catalog.quests, version);
        return;
      }
      const [title, entries] = {
        shop: ["在售商品", catalog.offers], income: ["可接工作", catalog.activities],
        workshop: ["可用配方", catalog.recipes], travel: ["可用路线", catalog.routes],
      }[feature];
      const panel = section(title, '<div class="table-list"></div>');
      const list = panel.querySelector(".table-list");
      entries.forEach((entry) => list.append(
        feature === "travel" ? travelRow(entry, version) : economyRow(feature, entry, version),
      ));
      if (!entries.length) list.textContent = "当前地点暂无" + title + "。";
      view.append(panel);
      if (feature === "shop") renderExchange(view, catalog, version);
    } catch (error) {
      if (!view.isConnected) return;
      if (error.code === "VALIDATION_FAILED" && pageCursors[feature]?.length) {
        pageCursors[feature].length = 0;
        if (feature === "board") {
          showToast("公告已更新，已返回首页。");
          renderFeature("board");
          return;
        }
      }
      status.textContent = error.message || "目录读取失败，请刷新重试。";
    } finally {
      refresh.disabled = actionPending;
    }
  }

  function partyRequestRow(request) {
    const invitation = request.type === "invitation";
    const title = invitation
      ? `来自 ${escapeHtml(request.captain_name || request.requester_name)} 的队伍邀请`
      : `${escapeHtml(request.requester_name)} 申请加入队伍`;
    const buttons = '<div class="action-row">'
      + `<button class="action-button" type="button" data-party-action="party.request.accept" data-request-id="${escapeHtml(request.id)}" data-party-version="${request.party_version}">接受</button>`
      + `<button class="action-button" type="button" data-party-action="party.request.reject" data-request-id="${escapeHtml(request.id)}" data-party-version="${request.party_version}">${invitation ? "拒绝" : "拒绝申请"}</button>`
      + "</div>";
    return `<article class="party-card"><strong>${title}</strong><span>队伍 ID <code>${escapeHtml(request.party_id)}</code></span>${buttons}</article>`;
  }

  function renderParty(container) {
    const view = document.createElement("div");
    view.className = "party-view";
    view.innerHTML = '<div class="bank-toolbar"><span role="status">正在读取队伍信息…</span><button class="action-button" type="button" data-party-refresh>刷新</button></div><div class="party-content"></div>';
    container.append(view);
    const status = view.querySelector('[role="status"]');
    const content = view.querySelector(".party-content");
    const refresh = view.querySelector("[data-party-refresh]");

    function pendingSection(title, requests, emptyText) {
      return `<section class="feature-section"><h3>${title}</h3><div class="party-card-list">${requests.length
        ? requests.map(partyRequestRow).join("") : `<p>${emptyText}</p>`}</div></section>`;
    }

    function renderData(data) {
      const party = data.party;
      let html = `<section class="feature-section"><h3>我的角色 ID</h3><p>分享此 ID 后，队长可以邀请你的角色。</p><p><code>${escapeHtml(characterId)}</code></p></section>`;
      if (!party) {
        html += '<section class="feature-section"><h3>创建队伍</h3><p>创建后你将成为队长。队伍最多 4 人，含队长。</p><button class="action-button" type="button" data-party-action="party.create" data-party-version="0">创建队伍</button></section>';
        html += '<section class="feature-section"><h3>申请加入</h3><form class="party-form" data-party-form="party.apply" data-party-version="0"><label>队伍 ID<input name="party_id" maxlength="128" required autocomplete="off"></label><button class="action-button" type="submit">提交申请</button></form><p>队伍 ID 由队长分享给成员。</p></section>';
      } else {
        const roster = party.members.map((member) => `<article class="party-card"><strong>${escapeHtml(member.name)}${member.role === "captain" ? " · 队长" : ""}</strong><span><code>${escapeHtml(member.character_id)}</code></span></article>`).join("");
        html += `<section class="feature-section"><h3>队伍成员</h3><p>队伍 ID <code>${escapeHtml(party.id)}</code> · ${party.member_count} / ${party.member_limit} 人</p><div class="party-card-list">${roster}</div></section>`;
        if (party.is_captain && party.member_count < party.member_limit) {
          html += `<section class="feature-section"><h3>邀请角色</h3><form class="party-form" data-party-form="party.invite" data-party-version="${party.version}"><label>角色 ID<input name="target_character_id" maxlength="128" required autocomplete="off"></label><button class="action-button" type="submit">发送邀请</button></form></section>`;
        }
        html += `<section class="feature-section"><h3>${party.is_captain ? "队伍管理" : "离开队伍"}</h3><p>${party.is_captain ? "队长离队会解散队伍，并取消尚未处理的请求。" : "离队后可以申请加入其他队伍。"}</p><button class="action-button" type="button" data-party-action="party.leave" data-party-version="${party.version}">${party.is_captain ? "解散队伍" : "退出队伍"}</button></section>`;
      }

      const availablePartyQuests = data.available_party_quests || [];
      if (party?.is_captain && availablePartyQuests.length) {
        html += `<section class="feature-section"><h3>可开始的组队任务</h3><div class="party-card-list">${availablePartyQuests.map((quest) => `<article class="party-card"><strong>${escapeHtml(quest.title)}</strong><span>${escapeHtml(quest.description)}</span><span>任务道具 ${escapeHtml(quest.task_item_name)} · 每位符合条件的队员可领取 ${escapeHtml(exactValue(quest, "reward_copper"))} 铜币</span><button class="action-button" type="button" data-party-action="party.quest.start" data-quest-id="${escapeHtml(quest.quest_id)}" data-quest-version="${escapeHtml(quest.quest_version)}" data-party-version="${party.version}">开始任务并锁定队伍</button></article>`).join("")}</div><p>开始后不能加入新队员。任务道具暂不消耗。</p></section>`;
      }

      const partyQuests = data.party_quests || [];
      if (partyQuests.length) {
        html += `<section class="feature-section"><h3>组队任务</h3><div class="party-card-list">${partyQuests.map((quest) => {
          const objectiveList = quest.objectives.map((objective) => `<li>${escapeHtml(objective.location_name)}探索 ${objective.progress} / ${objective.required}</li>`).join("");
          const roster = quest.members.map((member) => `<span>${escapeHtml(member.name)}${member.claimed ? " · 已领取" : member.left ? (member.reward_eligible ? " · 已离队，可领取" : " · 已离队，无奖励") : ""}</span>`).join("");
          const statusText = quest.status === "active" ? "进行中" : "已完成，可分别领取个人奖励";
          const claim = quest.can_claim ? `<button class="action-button" type="button" data-party-quest-claim="${escapeHtml(quest.id)}">领取我的 ${escapeHtml(exactValue(quest, "reward_copper"))} 铜币</button>` : "";
          const cancel = quest.status === "active" && party?.is_captain && party.id === quest.party_id
            ? `<button class="action-button" type="button" data-party-action="party.quest.cancel" data-party-quest-id="${escapeHtml(quest.id)}" data-party-version="${quest.party_version}">取消任务</button>` : "";
          return `<article class="party-card party-quest-card"><strong>${escapeHtml(quest.title)} · ${statusText}</strong><span>${escapeHtml(quest.description)}</span><ul>${objectiveList}</ul><div class="party-quest-roster">${roster}</div><div class="action-row">${claim}${cancel}</div></article>`;
        }).join("")}</div></section>`;
      }

      const requests = data.requests || [];
      const canRespond = party ? party.is_captain : true;
      const actionable = requests.filter((request) => request.type === "invitation" ? !party : canRespond);
      if (actionable.length || !party) {
        html += pendingSection("待处理请求", actionable, "暂无邀请或入队申请。");
      }
      if (data.outgoing_requests?.length) {
        html += `<section class="feature-section"><h3>已发送请求</h3><div class="party-card-list">${data.outgoing_requests.map((request) => `<article class="party-card"><strong>${request.type === "invitation" ? `已邀请 ${escapeHtml(request.target_name)}` : "已提交入队申请"}</strong><span>队伍 ID <code>${escapeHtml(request.party_id)}</code></span></article>`).join("")}</div></section>`;
      }
      content.innerHTML = html;
    }

    async function load() {
      refresh.disabled = true;
      status.textContent = "正在读取队伍信息…";
      try {
        const data = await apiRequest(`/api/v1/game/${encodeURIComponent(characterId)}/party`);
        if (!view.isConnected) return;
        renderData(data);
        status.textContent = data.party
          ? `队伍版本 ${data.party.version} · 成员 ${data.party.member_count} / ${data.party.member_limit}`
          : "当前没有加入队伍。";
      } catch (error) {
        if (view.isConnected) status.textContent = error.message || "队伍信息读取失败，请重试。";
      } finally {
        if (view.isConnected) refresh.disabled = false;
      }
    }

    async function submitPartyAction(actionName, version, payload, button) {
      if (actionName === "party.leave" && !window.confirm(button.textContent.trim() === "解散队伍"
        ? "确定解散队伍吗？所有成员都会离队。" : "确定退出队伍吗？")) return;
      if (actionName === "party.quest.start" && !window.confirm("开始任务后将锁定当前队伍成员，不能再加入队员。任务道具暂不消耗，是否开始？")) return;
      if (actionName === "party.quest.cancel" && !window.confirm("取消后所有队员都不能领取奖励，确定取消吗？")) return;
      view.querySelectorAll("button, input").forEach((control) => { control.disabled = true; });
      status.textContent = "正在提交队伍操作…";
      try {
        await apiRequest(`/api/v1/game/${encodeURIComponent(characterId)}/party/actions`, {
          method: "POST",
          body: { action: actionName, expected_party_version: version, payload },
          idempotencyKey: newIdempotencyKey(),
        });
        showToast("队伍状态已更新。");
        await load();
      } catch (error) {
        status.textContent = error.message || "队伍操作失败，请刷新后重试。";
        if (error.code === "PARTY_VERSION_CONFLICT") await load();
        else view.querySelectorAll("button, input").forEach((control) => { control.disabled = false; });
      }
    }

    refresh.addEventListener("click", () => { void load(); });
    view.addEventListener("submit", async (event) => {
      const form = event.target.closest("[data-party-form]");
      if (!form) return;
      event.preventDefault();
      const field = form.elements[0];
      const payload = form.dataset.partyForm === "party.invite"
        ? { target_character_id: field.value.trim() } : { party_id: field.value.trim() };
      let version = Number(form.dataset.partyVersion);
      if (form.dataset.partyForm === "party.apply") {
        const button = form.querySelector("button");
        button.disabled = true;
        status.textContent = "正在核对队伍…";
        try {
          const preview = await apiRequest(`/api/v1/game/${encodeURIComponent(characterId)}/party/lookup/${encodeURIComponent(payload.party_id)}`);
          version = preview.party.version;
          status.textContent = `${preview.party.captain_name} 的队伍 · ${preview.party.member_count} / ${preview.party.member_limit} 人`;
        } catch (error) {
          status.textContent = error.message || "无法读取这支队伍。";
          button.disabled = false;
          return;
        }
      }
      void submitPartyAction(form.dataset.partyForm, version, payload, form.querySelector("button"));
    });
    view.addEventListener("click", (event) => {
      const claim = event.target.closest("[data-party-quest-claim]");
      if (claim && !claim.disabled) {
        void submitGameAction("party.quest.claim", { party_quest_id: claim.dataset.partyQuestClaim });
        return;
      }
      const button = event.target.closest("[data-party-action]");
      if (!button || button.disabled) return;
      const actionName = button.dataset.partyAction;
      const payload = button.dataset.requestId ? { request_id: button.dataset.requestId }
        : actionName === "party.quest.start"
          ? { quest_id: button.dataset.questId, quest_version: button.dataset.questVersion }
          : actionName === "party.quest.cancel"
            ? { party_quest_id: button.dataset.partyQuestId } : {};
      void submitPartyAction(actionName, Number(button.dataset.partyVersion), payload, button);
    });
    void load();
  }

  function renderPendingFeature(container) {
    container.append(section(
      "服务端功能接入中",
      "<p>这个模块尚未接入权威游戏状态，当前不会修改角色数据。</p>",
    ));
  }

  function renderFeature(feature) {
    const button = document.querySelector('[data-feature="' + CSS.escape(feature) + '"]');
    els.featureTitle.textContent = button ? button.textContent.trim() : feature;
    els.featureDescription.textContent = copy[feature] || "该模块将在后续阶段接入服务端。";
    els.featureContent.replaceChildren();
    const renderers = {
      bank: renderBank, rest: renderRest, tactics: renderTactics, mail: renderCatalog, board: renderCatalog,
      travel: renderCatalog, shop: renderCatalog, income: renderCatalog, workshop: renderCatalog, quests: renderCatalog,
      party: renderParty,
    };
    (renderers[feature] || renderPendingFeature)(els.featureContent, feature);
    setServerButtonsDisabled();
  }

  async function loadInventoryPage(cursor, limit = 20) {
    const query = new URLSearchParams({ limit: String(limit) });
    if (cursor) query.set("after", cursor);
    const page = await apiRequest(`/api/v1/game/${encodeURIComponent(characterId)}/inventory?${query}`);
    if (!Array.isArray(page.inventory) || !Number.isInteger(page.currency?.copper_total)
        || !Number.isSafeInteger(page.total_stacks) || page.total_stacks < page.inventory.length
        || typeof page.has_more !== "boolean"
        || (page.has_more && (!page.next_cursor || !page.inventory.length || page.next_cursor === cursor))) {
      throw new ApiError("INVALID_RESPONSE", "无法读取背包数据。");
    }
    return page;
  }

  function sortedStackIds(stacks, mode) {
    const names = new Intl.Collator("zh-CN", { numeric: true });
    return [...stacks].sort((a, b) => {
      if (mode === "quantity") {
        const left = BigInt(a.quantity_text ?? a.quantity);
        const right = BigInt(b.quantity_text ?? b.quantity);
        return left === right ? 0 : left > right ? -1 : 1;
      }
      // Unlisted items follow catalog entries. Equal keys retain their existing slot order.
      if (Boolean(a.display) !== Boolean(b.display)) return a.display ? -1 : 1;
      return names.compare(a.display?.type ?? "", b.display?.type ?? "")
        || names.compare(a.display?.name ?? a.item_id, b.display?.name ?? b.item_id);
    }).map((stack) => stack.id);
  }

  function stackQuantity(text, available) {
    if (!/^[1-9]\d{0,18}$/.test(text) || BigInt(text) > BigInt(available)) {
      throw new RangeError(`请输入 1 到 ${available} 之间的整数。`);
    }
    // All inventory actions require a JSON integer, including quantities above 2^53 - 1.
    const quantity = Number(text);
    if (Number.isSafeInteger(quantity)) return quantity;
    if (typeof JSON.rawJSON !== "function") {
      throw new RangeError("浏览器无法精确提交这么大的数量，请分批操作。");
    }
    return JSON.rawJSON(text);
  }

  function availableQuantity(stack) {
    return String(BigInt(stack.quantity_text ?? stack.quantity) - (stack.equipped_slot ? 1n : 0n));
  }

  function confirmDrop(stack, group, version) {
    if (actionPending || !serverReady || version !== state.stateVersion) return;
    const dialog = els.dropDialog;
    const input = dialog.querySelector("#drop-count");
    const preview = dialog.querySelector("#drop-preview");
    const confirm = dialog.querySelector(".drop-confirm");
    const available = availableQuantity(stack);
    const name = stack.display?.name ?? stack.item_id;
    dialog.querySelector("#drop-item").textContent = `第 ${group} 组 · ${name} · 可丢弃 ${available} 件`;

    function updatePreview() {
      const text = input.value.trim();
      try {
        const quantity = stackQuantity(text, available);
        const remaining = BigInt(stack.quantity_text ?? stack.quantity) - BigInt(text);
        preview.textContent = remaining === 0n ? "将丢弃整组物品。" : `丢弃后本组剩余 ${remaining} 件。`;
        input.setAttribute("aria-invalid", "false");
        confirm.disabled = false;
        return quantity;
      } catch (error) {
        preview.textContent = error.message;
        input.setAttribute("aria-invalid", "true");
        confirm.disabled = true;
        return null;
      }
    }

    input.value = "1";
    input.oninput = updatePreview;
    dialog.querySelector(".drop-all").onclick = () => {
      input.value = available;
      updatePreview();
    };
    dialog.querySelector(".drop-cancel").onclick = () => dialog.close();
    confirm.onclick = () => {
      if (!dialog.open || actionPending) return;
      const quantity = updatePreview();
      if (quantity === null) return;
      dialog.close();
      if (version !== state.stateVersion || !serverReady) {
        showToast("背包已变化，请重新确认物品和数量。");
        return;
      }
      void submitGameAction("inventory.drop", { stack_id: stack.id, quantity });
    };
    updatePreview();
    dialog.showModal();
  }

  function addItemUseButton(item, stack, group, version) {
    const heal = stack.use?.heal_hp;
    if (!Number.isSafeInteger(heal) || heal <= 0) return;
    const { hpCurrent, hpMaximum } = state.character;
    const restored = Math.min(heal, hpMaximum - hpCurrent);
    const name = stack.display?.name ?? stack.item_id;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "action-button bag-use";
    button.disabled = actionPending || restored <= 0;
    button.textContent = restored > 0 ? `使用 · 恢复 ${restored} 点生命` : "生命值已满";
    button.setAttribute("aria-haspopup", "dialog");
    button.setAttribute("aria-label", `${button.textContent}，第 ${group} 组的${name}`);
    button.addEventListener("click", () => {
      if (!serverReady || actionPending || version !== state.stateVersion || restored <= 0) return;
      const remaining = BigInt(stack.quantity_text ?? stack.quantity) - 1n;
      confirmAction(
        { action: "inventory.use", payload: { stack_id: stack.id, quantity: 1 }, version },
        `使用${name}？`,
        `将消耗第 ${group} 组的 1 件${name}，本组剩余 ${remaining} 件。生命值预计从 ${hpCurrent} 恢复至 ${hpCurrent + restored} / ${hpMaximum}。`,
      );
    });
    item.append(button);
  }

  function addEquipmentButton(item, stack, version) {
    const slot = stack.equipped_slot || stack.equip_slot;
    if (!slot) return;
    const name = stack.display?.name ?? stack.item_id;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "action-button bag-equip";
    button.disabled = actionPending;
    button.textContent = stack.equipped_slot ? "已装备 · 卸下" : "装备" + (slot === "armor" ? "护甲" : "盾牌");
    button.addEventListener("click", () => {
      if (!serverReady || actionPending || version !== state.stateVersion) return;
      const task = stack.equipped_slot
        ? { action: "equipment.unequip", payload: { slot_id: slot }, version }
        : { action: "equipment.equip", payload: { slot_id: slot, stack_id: stack.id }, version };
      confirmAction(task, stack.equipped_slot ? "卸下装备" : "穿戴装备", `确认${stack.equipped_slot ? "卸下" : "装备"}${name}吗？`);
    });
    item.append(button);
  }

  function renderCapacity(node, page) {
    node.replaceChildren();
    const limits = page.capacity;
    if (!limits) return;

    function addLabel(text, warning) {
      const label = document.createElement("span");
      label.textContent = text;
      if (warning) label.className = "capacity-warning";
      node.append(label);
    }

    function showUsage(name, used, maximum, unit = "") {
      const remaining = BigInt(maximum) - BigInt(used);
      const note = remaining < 0n ? `（超出 ${-remaining}${unit}）` : remaining === 0n ? "（已满）" : "";
      addLabel(`${name} ${used} / ${maximum}${unit}${note}`, remaining <= 0n);
    }

    if (limits.unavailable) return addLabel("容量信息暂不可用", true);
    if (limits.max_stacks != null) {
      showUsage("容量", page.total_stacks, exactValue(limits, "max_stacks"), " 组");
    }
    if (limits.max_weight != null) {
      const maximum = exactValue(limits, "max_weight");
      if (limits.weight == null) addLabel(`负重未知（上限 ${maximum}）`, true);
      else showUsage("负重", exactValue(limits, "weight"), maximum);
    }
  }

  function showInitialAssets(list, receipt) {
    const details = document.createElement("details");
    details.className = "bag-initial-assets";
    const summary = document.createElement("summary");
    summary.textContent = "初始资产发放记录";
    const entries = receipt.items.map((item) => item.name + " × " + exactValue(item, "quantity"));
    if (receipt.copper > 0) entries.unshift(exactValue(receipt, "copper") + " 铜币");
    const description = document.createElement("p");
    description.textContent = "首次进入冒险时获得 " + entries.join("、") + "。";
    details.append(summary, description);
    list.before(details);
  }

  function renderBag() {
    if (els.dropDialog.open || pendingConfirm?.action === "inventory.use") {
      if (els.dropDialog.open) els.dropDialog.close();
      if (pendingConfirm?.action === "inventory.use") {
        pendingConfirm = null;
        els.dialog.close();
      }
      showToast("背包已变化，请重新确认物品和数量。");
    }
    const panel = els.panelContent;
    panel.innerHTML = `
      <div class="bag-summary">
        <strong></strong>
        <span role="status"></span>
        <div class="bag-actions">
          <fieldset class="bag-sort" disabled>
            <select aria-label="背包整理方式">
              <option value="category">按类别和名称</option>
              <option value="quantity">按数量从多到少</option>
            </select>
            <button class="action-button" type="button">整理背包</button>
          </fieldset>
          <button class="action-button bag-refresh" type="button">刷新</button>
        </div>
      </div>
      <div class="container-capacity"></div>
      <ul class="bag-list" aria-label="背包物品"></ul>
      <button type="button" class="action-button bag-more" hidden>加载更多</button>`;
    panel.scrollTop = 0;
    const status = panel.querySelector('[role="status"]');
    const refresh = panel.querySelector(".bag-refresh");
    const sortControls = panel.querySelector(".bag-sort");
    const order = sortControls.querySelector("select");
    const sort = sortControls.querySelector("button");
    order.value = bagSortMode;
    order.addEventListener("change", () => { bagSortMode = order.value; });
    sort.disabled = actionPending;
    const list = panel.querySelector(".bag-list");
    const capacity = panel.querySelector(".container-capacity");
    const more = panel.querySelector(".bag-more");
    const stacks = [];
    let total = 0;
    let cursor = null;

    if (!serverReady) {
      status.textContent = "冒险状态尚未同步，请稍后刷新。";
      refresh.addEventListener("click", async () => {
        refresh.disabled = true;
        try {
          await syncServerState();
        } catch (_) {
          markServerUnavailable("冒险状态同步失败，请重试。");
        }
      });
      return;
    }

    function setBusy(busy) {
      refresh.disabled = more.disabled = busy;
      sortControls.disabled = busy || total < 2;
    }

    async function reloadStaleBag() {
      stacks.length = total = 0;
      list.replaceChildren();
      capacity.replaceChildren();
      more.hidden = true;
      showToast("角色状态已变化，正在重新读取背包。");
      try {
        await syncServerState();
        if (list.isConnected) status.textContent = "背包数据版本不一致，请刷新。";
      } catch (_) {
        markServerUnavailable("冒险状态同步失败，切回页面时会重试。");
      }
    }

    async function sortBag() {
      if (actionPending || sortControls.disabled || !serverReady) return;
      const version = state.stateVersion;
      const all = stacks.slice();
      let next = cursor;
      setBusy(true);
      list.inert = true;
      try {
        // Read unseen pages without changing the displayed list or its next-page cursor.
        while (next) {
          status.textContent = `正在读取全部物品（${all.length} / ${total} 组）…`;
          const page = await loadInventoryPage(next, 100);
          if (!list.isConnected || els.panel.hidden) return;
          if (page.state_version !== version || page.total_stacks !== total) {
            throw new ApiError("STATE_VERSION_CONFLICT", "背包数据已变化。");
          }
          all.push(...page.inventory);
          if (all.length > total) throw new ApiError("INVALID_RESPONSE", "背包数量异常，请刷新。");
          next = page.has_more ? page.next_cursor : null;
        }
        const ids = sortedStackIds(all, order.value);
        if (ids.length !== total || ids.some((id) => typeof id !== "string" || !id) || new Set(ids).size !== total) {
          throw new ApiError("INVALID_RESPONSE", "背包数据不完整，请刷新。");
        }
        if (ids.every((id, index) => id === all[index].id)) {
          showToast("背包已按所选方式排列。");
          return;
        }
        status.textContent = "正在保存背包顺序…";
        await submitGameAction("inventory.sort", { stack_ids: ids }, "背包已整理。");
      } catch (error) {
        if (!list.isConnected || els.panel.hidden) return;
        if (error.code === "STATE_VERSION_CONFLICT") await reloadStaleBag();
        else showToast("整理未提交，" + (error.code === "NETWORK_ERROR" ? "网络连接失败，请重试。" : error.message));
      } finally {
        list.inert = false;
        setBusy(false);
        if (total) status.textContent = `已显示 ${stacks.length} / ${total} 组`;
      }
    }

    async function loadPage() {
      setBusy(true);
      status.textContent = "正在读取背包…";
      try {
        const page = await loadInventoryPage(cursor);
        // A later refresh or a switch to the character panel may have replaced this list.
        if (!list.isConnected || els.panel.hidden) return;
        if (page.state_version !== state.stateVersion || (cursor && page.total_stacks !== total)) {
          throw new ApiError("STATE_VERSION_CONFLICT", "背包数据已变化。");
        }
        stacks.push(...page.inventory);
        total = page.total_stacks;
        state.copperTotal = page.currency.copper_total_text ?? page.currency.copper_total;
        renderSidebar();
        if (!cursor) renderCapacity(capacity, page);
        if (!cursor && page.initial_assets) showInitialAssets(list, page.initial_assets);
        page.inventory.forEach((stack) => {
          const group = list.childElementCount + 1;
          const name = stack.display?.name ?? stack.item_id;
          const item = document.createElement("li");
          item.className = "bag-item";
          item.innerHTML = `
            <span>第 ${group} 组${stack.display?.type ? " · " + escapeHtml(stack.display.type) : ""}</span>
            <button type="button" class="bag-drop" aria-haspopup="dialog"
              aria-label="丢弃第 ${group} 组的${escapeHtml(name)}">丢弃</button>
            <strong>${escapeHtml(name)}</strong>
            <b>× ${escapeHtml(stack.quantity_text ?? stack.quantity)}</b>`;
          const drop = item.querySelector(".bag-drop");
          drop.disabled = actionPending;
          drop.addEventListener("click", () => confirmDrop(stack, group, page.state_version));
          drop.hidden = availableQuantity(stack) === "0";
          if (!drop.hidden) addItemUseButton(item, stack, group, page.state_version);
          addEquipmentButton(item, stack, page.state_version);
          list.append(item);
        });
        status.textContent = "已显示 " + list.childElementCount + " / " + page.total_stacks + " 组";
        if (!page.total_stacks) list.innerHTML = '<li class="bag-empty">背包里还没有物品。</li>';
        cursor = page.has_more ? page.next_cursor : null;
        more.hidden = !page.has_more;
        more.textContent = "加载更多";
      } catch (error) {
        if (!list.isConnected || els.panel.hidden) return;
        if (error.code === "STATE_VERSION_CONFLICT") {
          await reloadStaleBag();
          return;
        }
        status.textContent = error.message || "背包读取失败。";
        more.hidden = false;
        more.textContent = "重试";
      } finally {
        setBusy(false);
      }
    }

    refresh.addEventListener("click", renderBag);
    sort.addEventListener("click", sortBag);
    more.addEventListener("click", loadPage);
    void loadPage();
  }

  function bankItemRow(stack, actionName) {
    const label = actionName === "bank.deposit" ? "存入" : "取出";
    const name = stack.display?.name ?? stack.item_id;
    const available = availableQuantity(stack);
    const form = document.createElement("form");
    form.className = "item-row";
    form.innerHTML = `
      <div><strong>${escapeHtml(name)}</strong><span>${escapeHtml(stack.display?.type || "")}${stack.equipped_slot ? " · 已装备 1 件，显示可存数量" : ""}</span></div>
      <b>× ${escapeHtml(available)}</b>
      <div class="row-actions">
        <label>数量 <input type="text" inputmode="numeric" autocomplete="off" value="1"
          aria-label="${escapeHtml(name)}的${label}数量"></label>
        <button type="button" class="action-button">全部</button>
        <button type="submit" class="action-button">${label}</button>
      </div>`;
    if (available === "0") {
      form.querySelector(".row-actions").remove();
      return form;
    }
    const input = form.querySelector("input");
    form.querySelector('[type="button"]').addEventListener("click", () => {
      input.value = available;
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (actionPending || !form.isConnected) return;
      const text = input.value.trim();
      let quantity;
      try {
        quantity = stackQuantity(text, available);
      } catch (error) {
        showToast(error.message);
        input.select();
        return;
      }
      void submitGameAction(actionName, { stack_id: stack.id, quantity }, `已${label}${name} × ${text}。`);
    });
    return form;
  }

  function renderBank(container) {
    const view = document.createElement("div");
    view.className = "bank-view";
    view.innerHTML = `
      <div class="bank-toolbar">
        <span role="status"></span>
        <button type="button" class="action-button">刷新</button>
      </div>
      <div class="bank-columns" hidden>
        <section class="feature-section">
          <h3>背包物品 <small></small></h3>
          <div class="container-capacity"></div>
          <div class="item-list"></div>
          <button type="button" class="action-button bag-more" hidden>加载更多</button>
        </section>
        <section class="feature-section">
          <h3>银行物品 <small></small></h3>
          <div class="container-capacity"></div>
          <div class="item-list"></div>
        </section>
      </div>`;
    container.append(view);
    const status = view.querySelector('[role="status"]');
    const refresh = view.querySelector(".bank-toolbar button");
    const columns = view.querySelector(".bank-columns");
    const [bagList, bankList] = columns.querySelectorAll(".item-list");
    const [bagCount, bankCount] = columns.querySelectorAll("small");
    const [bagCapacity, bankCapacity] = columns.querySelectorAll(".container-capacity");
    const more = columns.querySelector(".bag-more");
    const version = state.stateVersion;
    let cursor = null;

    function isCurrent() {
      return view.isConnected && !els.placeholder.hidden && !actionPending && state.stateVersion === version;
    }

    async function refreshBank(versionConflict = false) {
      refresh.disabled = true;
      columns.hidden = true;
      status.textContent = versionConflict ? "角色状态已变化，正在重新同步…" : "正在同步冒险状态…";
      try {
        await syncServerState();
        // A changed state already replaced this view during synchronization.
        if (!isCurrent()) return;
        if (versionConflict) {
          status.textContent = "物品数据版本不一致，请刷新。";
          refresh.disabled = false;
        } else {
          renderFeature("bank");
        }
      } catch (_) {
        if (isCurrent()) markServerUnavailable("冒险状态同步失败，请重试。");
      }
    }

    async function loadPage() {
      refresh.disabled = more.disabled = true;
      status.textContent = cursor ? "正在读取更多背包物品…" : "正在读取银行和背包…";
      try {
        if (!cursor) {
          const vault = await apiRequest(`/api/v1/game/${encodeURIComponent(characterId)}/bank`);
          if (!isCurrent()) return;
          if (!Array.isArray(vault.bank) || vault.state_version == null) {
            throw new ApiError("INVALID_RESPONSE", "无法读取银行数据。");
          }
          if (vault.state_version !== version) throw new ApiError("STATE_VERSION_CONFLICT", "银行数据已变化。");
          bankCount.textContent = `共 ${vault.total_stacks} 组`;
          renderCapacity(bankCapacity, vault);
          vault.bank.forEach((stack) => bankList.append(bankItemRow(stack, "bank.withdraw")));
          if (!vault.bank.length) bankList.innerHTML = '<p class="bag-empty">银行里还没有物品。</p>';
        }
        const page = await loadInventoryPage(cursor);
        if (!isCurrent()) return;
        if (page.state_version !== version) throw new ApiError("STATE_VERSION_CONFLICT", "背包数据已变化。");
        if (!cursor) renderCapacity(bagCapacity, page);
        page.inventory.forEach((stack) => bagList.append(bankItemRow(stack, "bank.deposit")));
        bagCount.textContent = `已显示 ${bagList.childElementCount} / ${page.total_stacks} 组`;
        if (!page.total_stacks) bagList.innerHTML = '<p class="bag-empty">背包里还没有物品。</p>';
        cursor = page.next_cursor;
        more.hidden = !page.has_more;
        more.textContent = "加载更多";
        columns.hidden = false;
        const remaining = page.total_stacks - bagList.childElementCount;
        status.textContent = currentLocation().name
          + (page.has_more ? ` · 背包还有 ${remaining} 组物品，可在列表下方加载更多。` : "");
      } catch (error) {
        if (!isCurrent()) return;
        if (error.code === "STATE_VERSION_CONFLICT") {
          await refreshBank(true);
          return;
        }
        status.textContent = error.code === "NETWORK_ERROR" ? "网络连接失败，请重试。" : error.message;
        if (cursor) more.textContent = "重试";
      } finally {
        if (isCurrent()) refresh.disabled = more.disabled = false;
      }
    }

    refresh.addEventListener("click", () => { void refreshBank(); });
    more.addEventListener("click", loadPage);
    if (actionPending || !serverReady) {
      refresh.disabled = actionPending;
      status.textContent = actionPending ? "操作正在提交…" : "冒险状态尚未同步，请稍后刷新。";
      return;
    }
    void loadPage();
  }

  function closePanel() {
    els.panel.hidden = true;
    els.adventurePanel.classList.remove("with-feature-panel");
    if (state.activeView === "bag" || state.activeView === "character") {
      state.activeView = panelReturnView;
      updateNavigation();
      save();
    }
  }

  function openPanel(feature) {
    if (state.activeView !== "bag" && state.activeView !== "character") panelReturnView = state.activeView;
    state.activeView = feature;
    els.panel.hidden = false;
    els.adventurePanel.classList.add("with-feature-panel");
    els.panelTitle.textContent = feature === "bag" ? "背包" : "角色";
    if (feature === "bag") {
      renderBag();
    } else {
      els.panelContent.replaceChildren(els.characterPanel.querySelector(".character-sheet").cloneNode(true));
      renderSidebar();
    }
    updateNavigation();
    save();
  }

  function showView(feature) {
    if (feature === "mail" || feature === "board") pageCursors[feature].length = 0;
    if (feature === "mail") openMailId = null;
    state.activeView = feature;
    location.hash = feature === "home" ? "" : feature;
    closePanel();
    const isLog = feature === "home" || feature === "explore";
    els.adventureView.hidden = !isLog;
    els.placeholder.hidden = isLog;
    els.controls.hidden = feature !== "explore";
    if (isLog) els.featureContent.replaceChildren();
    else renderFeature(feature);
    updateNavigation();
    save();
  }

  function showFeature(button) {
    const feature = button.dataset.feature;
    setMenu(false);
    if (feature === "bag" && state.activeView === "bag") closePanel();
    else if (feature === "bag" || feature === "character") openPanel(feature);
    else showView(feature);
  }

  function syncServerState(options = {}) {
    if (syncPromise) return syncPromise;
    syncPromise = performServerSync(options).finally(() => {
      syncPromise = null;
    });
    return syncPromise;
  }

  async function performServerSync({ replaceLogs = false } = {}) {
    const logAfter = replaceLogs ? 0 : state.nextLogCursor;
    const query = new URLSearchParams({ log_after: String(logAfter), log_limit: "100", include_inventory: "0" });
    const response = await apiRequest(`/api/v1/game/${encodeURIComponent(characterId)}/state?${query}`);
    const snapshot = response.state;
    if (!snapshot || !snapshot.character || !snapshot.hp || !snapshot.location) {
      throw new ApiError("INVALID_RESPONSE", "服务端冒险状态缺少必要字段。");
    }

    const previousLevel = state.character.level;
    const previousVersion = state.stateVersion;
    csrfToken = response.csrf_token || csrfToken;
    state.stateVersion = snapshot.version;
    state.equipment = snapshot.equipment;
    state.armorClass = snapshot.armor_class;
    state.copperTotal = snapshot.currency?.copper_total_text ?? snapshot.currency?.copper_total ?? null;
    if (state.currentLocationId !== snapshot.location.id) pageCursors.board.length = 0;
    state.currentLocationId = snapshot.location.id;
    state.currentLocationName = snapshot.location.name;
    state.timeOfDay = snapshot.time_of_day;
    state.character = {
      level: snapshot.character.level,
      experience: snapshot.character.experience_points,
      hpCurrent: snapshot.hp.current,
      hpMaximum: snapshot.hp.maximum,
      injuries: snapshot.injuries,
      tactic: snapshot.tactic_id,
    };

    const incomingLogs = (response.logs || []).map(mapLog);
    if (replaceLogs) {
      state.logs = incomingLogs;
      state.unreadLog = false;
    } else {
      const existingIds = new Set(state.logs.map((item) => item.id));
      incomingLogs.forEach((item) => {
        if (!existingIds.has(item.id)) {
          state.logs.push(item);
          state.unreadLog = true;
        }
      });
    }
    state.nextLogCursor = response.next_log_cursor ?? state.nextLogCursor;
    const needsRefresh = !serverReady || previousVersion !== state.stateVersion;
    serverReady = true;
    renderAll();
    if (!actionPending && needsRefresh) refreshVisibleFeature();
    if (state.activeView === "bag" && needsRefresh) renderBag();

    if (previousLevel !== state.character.level && previousLevel > 0) {
      window.location.reload();
    }
  }

  function newIdempotencyKey() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return "game-" + Date.now() + "-" + Math.random().toString(16).slice(2);
  }

  async function syncAfterAction() {
    // A focus-triggered read may have started before the action was committed.
    if (syncPromise) await syncPromise.catch(() => {});
    await syncServerState();
  }

  async function submitGameAction(actionName, payload, successMessage) {
    if (!serverReady || actionPending) {
      showToast(serverReady ? "操作正在提交，请稍候。" : "冒险状态尚未同步，请稍后重试。");
      return null;
    }
    actionPending = true;
    renderStatus();
    setServerButtonsDisabled();
    try {
      const result = await apiRequest(`/api/v1/game/${encodeURIComponent(characterId)}/actions`, {
        method: "POST",
        idempotencyKey: newIdempotencyKey(),
        body: {
          action: actionName,
          expected_state_version: state.stateVersion,
          payload,
        },
      });
      let stateSynced = false;
      try {
        await syncAfterAction();
        stateSynced = true;
      } catch (_) {
        markServerUnavailable("操作已提交，但状态同步失败。切回页面时会再次尝试同步。");
      }
      if (stateSynced) {
        showToast(result.result?.message || successMessage || "操作已完成，状态已同步。");
      }
      return result;
    } catch (error) {
      if (actionName === "inventory.sort" && error.status === 413) {
        showToast("背包物品组数过多，超出单次整理请求的大小限制。原顺序已保留。");
      } else {
        showToast(error.message || "操作未完成。");
      }
      if (error.code === "STATE_VERSION_CONFLICT" || error.code === "NETWORK_ERROR" || error.status >= 500) {
        try {
          await syncAfterAction();
          if (error.code === "STATE_VERSION_CONFLICT") showToast("角色状态已变化，已重新同步。请核对后再操作。");
        } catch (_) {
          markServerUnavailable("无法重新读取服务端状态。切回页面时会再次尝试同步。");
        }
      }
      return null;
    } finally {
      actionPending = false;
      renderAll();
      refreshVisibleFeature();
      setServerButtonsDisabled();
    }
  }

  async function startExploration() {
    if (!serverReady || actionPending || state.character.hpCurrent <= 0) return;
    state.exploration = { status: "running" };
    renderStatus();
    const response = await submitGameAction("exploration.start", { location_id: state.currentLocationId });
    if (response?.result) {
      state.exploration = { status: "complete", message: response.result.message };
    } else {
      state.exploration = null;
    }
    renderStatus();
  }

  function handleAction(event) {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const actionName = button.dataset.action;
    if (actionName === "short-rest") {
      void submitGameAction("rest.start", { kind: "short" });
    } else if (actionName === "long-rest") {
      void submitGameAction("rest.start", { kind: "long" });
    } else if (actionName === "tactic") {
      void submitGameAction("tactic.set", { tactic_id: button.dataset.id });
    }
  }

  function confirmAction(task, title, message) {
    pendingConfirm = task;
    els.dialogTitle.textContent = title;
    els.dialogMessage.textContent = message;
    els.dialogConfirm.textContent = task.action === "inventory.use" ? "确认使用" : "确认";
    if (els.dialog && typeof els.dialog.showModal === "function") {
      els.dialog.showModal();
    } else if (window.confirm(message)) {
      void executeConfirm();
    } else {
      pendingConfirm = null;
    }
  }

  async function executeConfirm() {
    if (!pendingConfirm) return;
    const task = pendingConfirm;
    pendingConfirm = null;
    if (task.version != null && (task.version !== state.stateVersion || !serverReady)) {
      showToast("角色状态已变化，请重新确认操作。");
      return;
    }
    const result = await submitGameAction(task.action, task.payload);
    if (result && task.action === "travel.move") showView("home");
  }

  function setMenu(open) {
    if (!els.more) return;
    els.more.setAttribute("aria-expanded", String(open));
    const text = els.more.querySelector("span");
    if (text) text.textContent = open ? "收起" : "更多";
  }

  function setCharacterOpen(open) {
    if (els.characterToggle) els.characterToggle.setAttribute("aria-expanded", String(open));
  }

  function renderAll() {
    renderSidebar();
    renderScene();
    renderLogs();
    renderStatus();
    updateNavigation();
  }

  function refreshVisibleFeature() {
    if (els.placeholder.hidden) return;
    // The bag and character panels leave the underlying feature visible.
    renderFeature(els.panel.hidden ? state.activeView : panelReturnView);
  }

  function markServerUnavailable(message) {
    serverReady = false;
    if (state.activeView === "bag") renderBag();
    renderAll();
    refreshVisibleFeature();
    if (message) showToast(message);
  }

  els.buttons.forEach((button) => button.addEventListener("click", () => showFeature(button)));
  els.panelClose.addEventListener("click", closePanel);
  els.returnButton.addEventListener("click", () => showView("home"));
  els.start.addEventListener("click", () => { void startExploration(); });
  els.filter.addEventListener("change", () => { save(); renderLogs(); });
  els.detail.addEventListener("click", () => {
    state.mechanismDetailsVisible = !state.mechanismDetailsVisible;
    els.detail.setAttribute("aria-expanded", String(state.mechanismDetailsVisible));
    els.detail.textContent = "机制明细：" + (state.mechanismDetailsVisible ? "显示" : "隐藏");
    save();
    renderLogs();
  });
  els.newLog.addEventListener("click", () => { els.log.scrollTop = els.log.scrollHeight; markRead(); });
  els.log.addEventListener("scroll", () => {
    if (els.log.scrollHeight - els.log.scrollTop - els.log.clientHeight < 24) markRead();
  });
  els.more?.addEventListener("click", () => setMenu(els.more.getAttribute("aria-expanded") !== "true"));
  els.characterToggle?.addEventListener("click", () => setCharacterOpen(els.characterToggle.getAttribute("aria-expanded") !== "true"));
  els.dialogConfirm?.addEventListener("click", () => { els.dialog.close(); void executeConfirm(); });
  els.dialogCancel?.addEventListener("click", () => { pendingConfirm = null; els.dialog.close(); });
  els.dialog?.addEventListener("cancel", () => { pendingConfirm = null; });
  els.logout?.addEventListener("click", async () => {
    els.logout.disabled = true;
    try {
      await fetch("/api/v1/auth/logout", { method: "POST", credentials: "same-origin" });
    } catch (_) {}
    window.location.assign("/login");
  });
  window.addEventListener("focus", () => {
    if (actionPending) return;
    syncServerState().catch(() => {
      markServerUnavailable("状态同步失败。切回页面时会再次尝试同步。");
    });
  });

  async function initialize() {
    const requestedView = location.hash.slice(1);
    if (requestedView && document.querySelector(`[data-feature="${CSS.escape(requestedView)}"]`)) {
      state.activeView = requestedView;
    }
    if (els.filter) els.filter.value = preferences.logFilter;
    renderAll();
    if (state.activeView === "bag" || state.activeView === "character") openPanel(state.activeView);
    else showView(state.activeView);
    showToast("正在同步冒险状态…");
    try {
      await syncServerState({ replaceLogs: true });
      if (state.activeView === "character") openPanel(state.activeView);
      els.detail.setAttribute("aria-expanded", String(state.mechanismDetailsVisible));
      els.detail.textContent = "机制明细：" + (state.mechanismDetailsVisible ? "显示" : "隐藏");
    } catch (error) {
      serverReady = false;
      renderAll();
      refreshVisibleFeature();
      showToast(error.message || "无法读取服务端冒险状态。切回页面时会再次尝试同步。");
    }
  }

  void initialize();
})();
