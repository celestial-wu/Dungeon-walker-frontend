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
    earlier: document.getElementById("earlier-logs"),
    guide: document.getElementById("location-guide"),
    filter: document.getElementById("log-filter"),
    detail: document.getElementById("log-detail-toggle"),
    newLog: document.getElementById("new-log-indicator"),
    start: document.getElementById("start-exploration"),
    site: document.getElementById("exploration-site"),
    rounds: document.getElementById("exploration-rounds"),
    threshold: document.getElementById("retreat-threshold"),
    autoRest: document.getElementById("auto-rest"),
    preview: document.getElementById("exploration-preview"),
    stop: document.getElementById("run-stop"),
    sync: document.getElementById("run-sync"),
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
  let countdownTimer = null;
  let failedResolution = null;
  let syncedAt = 0;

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
      earlierCursor: null,
      guide: null,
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
      adventure: null,
      activeBattleId: null,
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
    if (detail.experience_awarded != null && detail.damage_taken != null) {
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
    if (detail.skill_id && detail.die != null) {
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

  function mergeLogPage(page, direction) {
    const incoming = page.logs.map(mapLog);
    if (direction === "latest") {
      state.logs = incoming;
      state.unreadLog = false;
    } else {
      const known = new Set(state.logs.map((item) => item.id));
      const added = incoming.filter(({ id }) => !known.has(id) && known.add(id));
      if (direction === "before") state.logs.unshift(...added);
      else if (added.length) {
        state.logs.push(...added);
        state.unreadLog = true;
      }
    }
    if (direction !== "after") state.earlierCursor = page.previous_log_cursor ?? null;
    if (direction !== "before") state.nextLogCursor = page.next_log_cursor;
  }

  async function loadEarlierLogs() {
    const cursor = state.earlierCursor;
    if (cursor == null || els.earlier.disabled) return;
    els.earlier.disabled = true;
    try {
      const query = new URLSearchParams({ log_before: cursor, log_limit: 100, include_inventory: 0 });
      const page = await apiRequest(`/api/v1/game/${encodeURIComponent(characterId)}/state?${query}`);
      if (cursor !== state.earlierCursor) return;
      const top = els.log.scrollTop;
      const height = els.log.scrollHeight;
      mergeLogPage(page, "before");
      renderLogs();
      els.log.scrollTop = top + els.log.scrollHeight - height;
      els.log.focus({ preventScroll: true });
    } catch (error) {
      showToast(error.message || "历史日志读取失败，请重试。");
    } finally {
      els.earlier.disabled = false;
    }
  }

  function renderLogs() {
    if (!els.log) return;
    els.earlier.hidden = state.earlierCursor == null;
    const top = els.log.scrollTop;
    const filter = els.filter?.value || "all";
    els.log.replaceChildren();
    const visibleLogs = state.logs.filter((item) => filter === "all" || item.type === filter);
    visibleLogs.forEach((item) => {
      const node = document.createElement("p");
      node.dataset.logId = item.id;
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
    els.log.scrollTop = top;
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
    document.querySelectorAll("[data-recovery-summary]").forEach((panel) => renderResources(panel));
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

  const serviceNames = {
    quests: "任务", income: "赚取收入", shop: "店铺", workshop: "工坊", bank: "银行",
    rest: "休息", travel: "旅行", board: "公告板", explore: "探索", tactics: "战术", mail: "邮箱",
  };

  function serviceHint(feature) {
    const service = state.guide?.services?.[feature];
    const places = (service?.locations || []).map((id) => locations[id]?.name || id).join("、");
    const name = serviceNames[feature];
    switch (service?.status) {
      case "closed": return name + "暂未开放。";
      case "empty": return "当前地点暂无" + name + "内容。";
      case "elsewhere": return "当地没有此服务，可前往" + places + "。";
      case "locked": return service.minimum_level > state.character.level
        ? "需达到 " + service.minimum_level + " 级。" : "当前职业或技能不符合条件。";
      case "sold_out": return "商品已售罄或已达个人限购上限。";
      case "completed": return "已领取全部可用委托奖励。";
      case "error": return name + "读取失败，请刷新重试。";
      default: return "";
    }
  }

  function viewLink(feature, label = serviceNames[feature]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "guide-link";
    button.textContent = label;
    button.addEventListener("click", () => {
      if (feature === "bag" || feature === "character") openPanel(feature);
      else showView(feature);
    });
    return button;
  }

  function renderGuide() {
    const guide = state.guide;
    els.guide.replaceChildren();
    els.guide.hidden = state.activeView === "explore";
    if (!serverReady || !guide) {
      els.guide.textContent = "正在等待服务器同步，无法读取当地服务。";
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "guide-link";
      retry.textContent = "重新读取";
      retry.addEventListener("click", () => syncServerState().catch(() => markServerUnavailable("同步失败，请重试。")));
      els.guide.append(retry);
      return;
    }
    const line = (text, className = "") => {
      const p = document.createElement("p");
      p.textContent = text;
      p.className = className;
      els.guide.append(p);
    };
    const home = state.currentLocationId === "camp";
    const run = state.adventure?.run;
    if (run?.reason) line(run.name + " · " + run.reason);
    if (state.activeBattleId) {
      line((run?.status === "battle" ? run.name : "独立陪练") + " · 战斗中，其他行动暂停。");
      els.guide.append(viewLink("tactics", "继续战斗"));
      return;
    }
    if (state.logs.at(-1)?.detail?.battle_id || ["fled", "lost", "encounter"].includes(run?.stop_reason)) {
      els.guide.append(viewLink("tactics", "查看战报"));
    }
    if (busyRun()) {
      line(`${run.name} · 第 ${run.round_no}/${run.round_limit} 轮。行动期间可以查看背包、角色和日志。`);
      return;
    }
    const route = guide.return_route;
    if (needsEscort()) {
      line("危险探索已经暂停，可免费返回营地，长休可减轻一层伤势。");
      els.guide.append(escortButton());
    }
    if (!home) {
      const returnText = route
        ? `回营${route.cost_copper ? "需 " + exactValue(route, "cost_copper") + " 铜币" : "免费"}`
        : "当前没有直达营地的路线";
      line(`沿途可能受伤，请在出发前确认探索点风险。${returnText}。`);
      for (const site of state.adventure?.sites || []) {
        line(siteDescription(site));
      }
    }
    for (const quest of guide.quests.slice(0, 3)) {
      const goals = quest.objectives.map((goal) => goal.location_name + " " + goal.progress + "/" + goal.required);
      const prefix = { available: "可接取", active: "进行中", complete: "待领取" }[quest.status];
      line(`${prefix} · ${quest.title} · ${goals.join("、")} · ${exactValue(quest, "reward_copper")} 铜币`);
    }
    if (home && !guide.quests.length) line("营地休整 · " + serviceHint("quests") + "出发前可查看旅行路线。");
    const links = document.createElement("div");
    links.className = "guide-links";
    const choices = home ? ["quests", "income", "shop", "workshop", "bank", "rest", "travel"]
      : ["explore", "quests", "travel", "rest"];
    for (const feature of choices) {
      const hint = serviceHint(feature);
      const label = feature === "travel" && route ? "回营路线" : serviceNames[feature];
      if (!hint || guide.services[feature]?.status === "completed") links.append(viewLink(feature, label));
      else if (feature === "quests" && !home && !guide.quests.length) line(hint);
      else if (feature === "shop" && guide.services.shop.status === "sold_out") line(hint);
    }
    if (guide.notice) links.append(viewLink("board", "公告 · " + guide.notice.title));
    const unclaimed = (guide.outstanding?.mail || 0) + (guide.outstanding?.pending || 0);
    if (unclaimed) links.append(viewLink("mail", "待领战利品 " + unclaimed + " 件"));
    els.guide.append(links);
    const latest = state.logs.at(-1);
    if (latest) line("最近 · " + latest.message, "guide-notice");
  }

  function renderScene() {
    const place = currentLocation();
    renderGuide();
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
    renderExplorationOptions();
  }

  function busyRun() {
    return state.adventure?.run?.status === "waiting";
  }

  function readOnlyBag() {
    return busyRun() || Boolean(state.activeBattleId);
  }

  function runKeys(run) {
    return { run_id: run.run_id, round_no: run.round_no, run_version: run.run_version };
  }

  function planLabel(rounds) {
    return rounds === 1 ? "只做 1 次" : `连续 ${rounds} 次`;
  }

  function planText(seconds, rounds) {
    return `${planLabel(rounds)}，每轮 ${seconds} 秒，合计 ${seconds * rounds} 秒，无需铜币或补给。`
      + (rounds === 1 ? "完成后不自动续做。" : `每轮自动继续，离线最多补算 ${state.adventure.offline_rounds} 轮。`)
      + "到期前可取消，到期后停止会先结算本轮。";
  }

  function populateRounds(select, limit = state.adventure?.max_rounds || 1) {
    if (select.childElementCount === limit) return;
    select.replaceChildren();
    for (let count = 1; count <= limit; count++) {
      const option = document.createElement("option");
      option.value = String(count);
      option.textContent = planLabel(count);
      select.append(option);
    }
    select.value = "1";
  }

  function chosenSite() {
    return state.adventure?.sites?.find((site) => site.site_id === els.site.value);
  }

  function siteDescription(site) {
    if (!site.discovered) return site.name + " · 未发现 · " + site.reason;
    const progress = site.progress === 100 ? "已完成，可重复探索" : `${site.progress}% · 每轮 +${site.step}%`;
    const drops = site.drops.length ? " · 可获得" + site.drops.join("、") : "";
    const unlock = site.unlocks.length ? " · 首次完成解锁" + site.unlocks.join("、") : "";
    const encounter = site.encounter ? " · 首战" + site.encounter + "，获胜才有收益，战后停止续探" : "";
    return `${site.name} · ${site.minimum_level} 级 · ${site.risk}风险 · ${progress}${drops}${unlock}${encounter}`;
  }

  function selectedRecovery() {
    return { below_percent: Number(els.threshold.value) || 0, auto_rest: Boolean(els.autoRest.checked) };
  }

  function recoveryPlan() {
    const policy = selectedRecovery();
    const threshold = policy.below_percent ? "生命低于 " + policy.below_percent + "%、" : "";
    return threshold + "倒地或满伤势时停止。" + (policy.auto_rest
      ? "条件允许时免费回营休整 1 次，不扣补给，不自动再出发。" : "不自动休整。");
  }

  function renderExplorationOptions() {
    const sites = state.adventure?.sites || [];
    const selected = els.site.value;
    els.site.replaceChildren();
    for (const site of sites) {
      const option = document.createElement("option");
      option.value = site.site_id;
      option.textContent = site.name + (site.available ? " · " + site.progress + "%" : " · 未开放");
      els.site.append(option);
    }
    els.site.value = sites.some((site) => site.site_id === selected) ? selected : sites[0]?.site_id || "";
    const site = chosenSite();
    populateRounds(els.rounds, site?.encounter ? 1 : undefined);
    els.preview.textContent = site?.available ? siteDescription(site) + "。" + planText(site.duration_seconds, Number(els.rounds.value)) + recoveryPlan()
      : site?.reason || "当前没有可用探索点。";
  }

  function remainingSeconds(run, elapsedMs) {
    return Math.max(0, Math.ceil((run.due_at - state.adventure.server_time_ms - elapsedMs) / 1000));
  }

  async function resolveCurrentRound() {
    const run = state.adventure?.run;
    if (!busyRun() || actionPending || !serverReady) return;
    const key = run.run_id + "/" + run.round_no;
    failedResolution = key;
    const response = await submitGameAction("adventure.resolve", runKeys(run));
    if (response) failedResolution = null;
    renderStatus();
  }

  function renderStatus() {
    window.clearTimeout(countdownTimer);
    const run = state.adventure?.run;
    const active = busyRun();
    els.site.disabled = els.rounds.disabled = readOnlyBag() || actionPending || !serverReady;
    els.autoRest.disabled = els.threshold.disabled = els.site.disabled;
    els.start.disabled = els.site.disabled || !chosenSite()?.available;
    els.start.textContent = active ? "行动中" : planLabel(Number(els.rounds.value) || 1);
    els.status.hidden = !active;
    if (!active) return;
    const remaining = remainingSeconds(run, performance.now() - syncedAt);
    const percent = Math.max(0, Math.min(100, Math.floor(100 * (1 - remaining / run.duration_seconds))));
    const manual = failedResolution === run.run_id + "/" + run.round_no;
    els.statusTitle.textContent = `${run.name} · 第 ${run.round_no}/${run.round_limit} 轮`;
    els.statusDetail.textContent = !serverReady ? "连接中断，请重新同步。" : remaining
      ? `剩余 ${remaining} 秒 · ${run.round_no < run.round_limit ? "到期自动续做" : "本轮结束后停止"}`
      : actionPending ? "正在确认结算…" : "本轮已到期，请同步结果。";
    els.progress.value = percent;
    els.percent.textContent = percent + "%";
    els.stop.disabled = actionPending || !serverReady;
    els.stop.textContent = remaining ? "停止行动" : "结算并停止";
    els.sync.hidden = serverReady && (!manual || remaining > 0);
    els.sync.disabled = actionPending;
    if (serverReady && !actionPending && !manual && !document.hidden) {
      countdownTimer = window.setTimeout(remaining ? renderStatus : resolveCurrentRound, remaining ? 500 : 0);
    }
  }

  function updateNavigation() {
    els.buttons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.feature === state.activeView));
      button.disabled = readOnlyBag() && !["home", "bag", "character"].includes(button.dataset.feature)
        && !(state.activeBattleId && button.dataset.feature === "tactics");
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
      button.disabled = !serverReady || actionPending || readOnlyBag()
        || (button.classList.contains("bag-use") && state.character.hpCurrent >= state.character.hpMaximum);
    });
    document.querySelectorAll("[data-turn]").forEach((button) => {
      button.disabled = !serverReady || actionPending || !state.activeBattleId || Boolean(button.dataset.unavailable);
    });
    if (actionPending) {
      els.featureContent.querySelectorAll(".bank-view button, .bank-view input, .economy-view button").forEach((control) => {
        control.disabled = true;
      });
    }
  }

  function needsEscort() {
    return state.currentLocationId !== "camp" && (state.character.hpCurrent <= 0
      || state.character.injuries >= (state.recovery?.max_injuries || 3));
  }

  function escortButton() {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "guide-link";
    button.textContent = "免费护送回营";
    button.addEventListener("click", () => confirmAction({
      action: "recovery.return", payload: {}, version: state.stateVersion,
    }, "紧急回营", "免费返回营地。抵达后请在休息页选择恢复项目。"));
    return button;
  }

  function renderResources(panel) {
    panel.replaceChildren();
    const cycles = { short: "短休", long: "长休", explore: "探索轮", battle: "战斗轮" };
    for (const resource of state.recovery?.resources || []) {
      const row = document.createElement("p");
      row.textContent = `${resource.name} ${resource.remaining}/${resource.maximum} · ${cycles[resource.refresh]}恢复`;
      panel.append(row);
    }
    for (const effect of state.recovery?.effects || []) {
      const row = document.createElement("p");
      row.textContent = `${effect.category} · ${effect.name} · 剩余 ${effect.remaining} 次${cycles[effect.tick_on]}`
        + (effect.damage ? ` · 每次受到 ${effect.damage} 点伤害` : "");
      panel.append(row);
    }
  }

  function restText(quote) {
    const parts = [`生命 ${quote.hp_before} → ${quote.hp_after}`, `伤势 ${quote.injuries_before} → ${quote.injuries_after}`];
    parts.push(quote.cost_copper ? `${quote.cost_copper} 铜币` : "免费");
    if (quote.supply_name) parts.push("消耗 " + quote.supply_name + " × 1");
    if (quote.refresh.length) parts.push("刷新 " + quote.refresh.map((resource) => resource.name).join("、"));
    if (quote.effects.length) parts.push("推进 " + quote.effects.map((effect) => effect.name).join("、"));
    parts.push(quote.time_of_day === "day" ? "结束时为白昼" : "结束时为夜晚");
    return parts.join(" · ");
  }

  function renderRest(container) {
    if (!serverReady || !state.recovery) {
      container.append(section("休息", "<p>请等待同步恢复状态。</p>"));
      return;
    }
    const version = state.stateVersion;
    if (state.guide?.services?.rest.status !== "open") {
      if (needsEscort()) container.append(escortButton());
    } else for (const quote of state.recovery.rest) {
      const title = quote.kind === "short" ? "短休" : "长休";
      const text = restText(quote);
      const panel = section(title, "<p>" + escapeHtml(text) + "</p>");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "action-button";
      button.disabled = !quote.available || actionPending;
      button.textContent = quote.available ? "开始" + title : quote.reason;
      button.addEventListener("click", () => confirmAction({
        action: "rest.start", payload: { kind: quote.kind, rest_version: quote.rest_version }, version,
      }, "确认" + title, text));
      panel.append(button);
      container.append(panel);
    }
    const aid = state.recovery.resources.find((r) => r.resource_id === "field-aid");
    if (!aid) return;
    const available = state.character.hpCurrent > 0 && state.character.hpCurrent < state.character.hpMaximum;
    const panel = section("野外急救", "<p>可在战斗外恢复 2 点生命。每次长休刷新，倒地时只能先回营。</p>");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "action-button";
    button.textContent = `急救 · 可用 ${aid.remaining}/${aid.maximum}`;
    button.disabled = !available || !aid.remaining || actionPending;
    button.addEventListener("click", () => confirmAction({ action: "recovery.aid", payload: {}, version },
      "使用野外急救", "消耗 1 次急救，最多恢复 2 点生命。"));
    panel.append(button);
    container.append(panel);
  }

  function renderTactics(container) {
    const choices = [
      ["careful", "谨慎", "生命不高于三分之一时撤离，低于一半时先用敷料"],
      ["balanced", "均衡", "生命低于一半时先用敷料，缺少则进攻"],
      ["aggressive", "激进", "优先普通攻击"],
    ];
    if (!state.activeBattleId) container.append(section("战斗倾向", choices.map((item) => (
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

  function battleControls(battle) {
    const from = battle.source?.kind === "explore"
      ? battle.source.name + " · 探索第 " + battle.source.round_no + " 轮，获胜才结算" : "独立陪练 · 无探索收益";
    const supplies = battle.supplies;
    const controls = [["attack", "普通攻击"], ["use", "使用敷料"], ["auto", "自动一步"], ["flee", "撤离"]];
    return "<p>" + escapeHtml(from) + "</p><p>" + escapeHtml(battle.next_decision?.message || "")
      + "</p><p>蓝芦敷料 × " + escapeHtml(supplies.available) + " · "
      + escapeHtml(supplies.reason || ("恢复 " + supplies.heal_hp + " HP，用后敌方反击")) + "</p>"
      + '<div class="action-row">' + controls.map(([key, label]) => {
        const disabled = battle.turn !== "player" || (key === "use" && supplies.reason);
        return '<button type="button" class="action-button" data-turn="' + key + '" data-action="battle-turn"'
          + (disabled ? ' disabled data-unavailable="1"' : "") + ">" + label + "</button>";
      }).join("") + "</div>";
  }

  function battleDetail(detail, participants) {
    const strikes = Array.isArray(detail?.strikes) ? detail.strikes : [];
    return [detail?.message, ...strikes.map((strike) => battleStrikeSummary(strike, participants))]
      .filter(Boolean).join(" ") || "战斗事件。";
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
              + "</div>" + battleControls(battle) + "<p>" + escapeHtml(battle.last_event.message) + "</p>",
          );
          content.append(panel);
        } else if (battle) {
          const player = battle.participants.player;
          const npc = battle.participants.npc;
          content.append(section(
            { won: "战斗胜利", lost: "战斗败北", fled: "已撤离" }[battle.status] || "战斗结束",
            "<p>" + escapeHtml(battle.last_event.message) + "</p>"
              + '<div class="battle-participants">'
              + '<div class="battle-card"><strong>' + escapeHtml(player.name) + "</strong><span>生命值 "
              + battleHpText(player) + "</span></div>"
              + '<div class="battle-card"><strong>' + escapeHtml(npc.name) + "</strong><span>生命值 "
              + battleHpText(npc) + "</span></div></div>",
          ));
          if (needsEscort()) content.append(escortButton());
          else if (state.currentLocationId !== "camp") content.append(viewLink("travel", "查看回程"));
          else content.append(viewLink("rest", "查看休息"));
          if (battle.last_event?.settlement?.item_reward?.destination === "mail"
              || battle.last_event?.settlement?.item_reward?.destination === "pending") {
            content.append(viewLink("mail", "查看战利品"));
          }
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
                detail.textContent = battleDetail(event.detail, battle.participants);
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
        const encounterPanel = section("独立陪练 · 不发探索奖励", '<div class="table-list"></div>');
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
        if (battle?.status !== "active") content.append(encounterPanel);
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
          "确认陪练", "与" + encounter.name + "开始独立陪练。无奖励，受伤和用物会保留。",
        );
      } else if (button.dataset.action === "battle-turn" && !button.disabled) {
        const battle = battlePage?.battle;
        if (!battle || battle.status !== "active" || battle.turn !== "player") return;
        const payload = { battle_id: battle.battle_id, battle_version: battle.battle_version };
        const name = "battle." + button.dataset.turn;
        if (name === "battle.flee") confirmAction({ action: name, payload, version: state.stateVersion },
          "确认撤离", "撤离后保留已有损伤和消耗，本场没有通关奖励。");
        else void submitGameAction(name, payload);
      }
    });
    void loadBattle();
  }

  function routeDescription(route) {
    const via = route.via?.length ? "经停" + route.via.map((stop) => stop.name).join("、") : "直达";
    const back = route.destination_id === "camp" ? "本次免费回营" : route.free_return ? "可免费回营" : "暂无直达回营路线";
    return `${via} · ${back}`;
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
    const timing = `${routeDescription(route)} · 路程共 ${route.travel_minutes} 分钟（游戏内），${arrival}抵达`;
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

  function ingredientPreview(ingredients) {
    return ingredients.map((item) => {
      const need = BigInt(exactValue(item, "quantity"));
      const available = BigInt(exactValue(item, "available"));
      const shortage = need > available ? need - available : 0n;
      const bank = exactValue(item, "bank");
      const reserved = exactValue(item, "reserved");
      const note = shortage ? " · 还缺 " + shortage : " · 已备齐";
      return {
        text: `${item.name} · 背包可用 ${available}/${need} · 银行 ${bank} · 保留 ${reserved}${note}`,
        shortage, sources: shortage ? item.sources : [],
      };
    });
  }

  function addRecipePreview(form, entry) {
    const preview = ingredientPreview(entry.ingredients);
    const missing = preview.some((item) => item.shortage);
    const row = form.querySelector(".row-actions");
    const info = document.createElement("div");
    info.className = "ingredients";
    const sources = new Map();
    for (const item of preview) {
      const text = document.createElement("span");
      text.textContent = item.text;
      if (item.shortage) text.className = "shortage";
      info.append(text);
      for (const source of item.sources) sources.set(source.label, source.feature);
    }
    row.before(info);
    const needCoins = BigInt(exactValue(entry, "cost_copper")) > BigInt(state.copperTotal);
    if (needCoins) sources.set("赚取收入", "income");
    const submit = row.querySelector("button");
    submit.disabled = missing || needCoins;
    if (submit.disabled) submit.textContent = missing ? "缺少材料" : "铜币不足";
    for (const [label, feature] of sources) {
      if (feature === "shop" && state.guide?.services?.shop?.status === "sold_out") continue;
      if (feature === "workshop") {
        const link = document.createElement("button");
        link.type = "button";
        link.className = "guide-link";
        link.textContent = label;
        link.addEventListener("click", () => {
          const target = [...els.featureContent.querySelectorAll("[data-output-name]")].find((item) =>
            label === "在工坊制作" + item.dataset.outputName);
          target?.focus();
        });
        row.append(link);
      } else row.append(viewLink(feature, label));
    }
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
      detail = `${check} · 成功可得 ${reward} 铜币 · ${time}` + (entry.duration_seconds ? ` · 每轮 ${entry.duration_seconds} 秒` : "");
      const timing = entry.advance_time ? "无论成败，都会推进一个时段。" : "完成后时段不变。";
      incomeMessage = `${check}。成功可得 ${reward} 铜币，失败无报酬。${timing}`;
    }
    form.innerHTML = `<div><strong>${escapeHtml(entry.name)}</strong><span>${escapeHtml(detail)}</span></div>
      <div class="row-actions">
        ${isShop ? '<label>数量 <input inputmode="numeric" value="1" required></label>' : ""}
        <button type="submit" class="action-button">${label}</button>
      </div>`;
    if (isShop && entry.remaining === 0) {
      const row = form.querySelector(".row-actions");
      row.replaceChildren("已售罄或已达限购上限");
      if (entry.id === "buy-gauze") row.append(viewLink("workshop", "用 2 份蓝芦织净布"));
      return form;
    }
    if (isWorkshop) {
      form.tabIndex = -1;
      form.dataset.outputName = entry.name;
      addRecipePreview(form, entry);
    }
    if (feature === "income" && entry.duration_seconds) {
      const rounds = document.createElement("select");
      rounds.setAttribute("aria-label", "工作轮数");
      populateRounds(rounds);
      form.querySelector(".row-actions").prepend(rounds);
    }
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (actionPending || !serverReady || !form.isConnected) return;
      if (form.querySelector('[type="submit"]')?.disabled) return;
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
        const rounds = Number(form.querySelector("select")?.value || 1);
        const payload = entry.duration_seconds
          ? { kind: "income", activity_id: entry.id, preview_version: entry.activity_version, rounds }
          : { activity_id: entry.id, activity_version: entry.activity_version };
        confirmAction({ action: entry.duration_seconds ? "adventure.start" : "income.start", payload, version },
          label + " · " + entry.name, incomeMessage + (entry.duration_seconds ? planText(entry.duration_seconds, rounds) : ""));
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
      view.append(section("任务", "<p>" + escapeHtml(serviceHint("quests") || "暂无可接取的任务。") + "</p>"));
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

  function pendingRewardLabel(item) {
    return item.name + " × " + exactValue(item, "quantity");
  }

  function addPendingRewards(view, version) {
    const panel = section("待领战利品", "<p>邮箱附件已满时，战利品会保留在这里。腾出背包空间后即可取回。</p>");
    const list = document.createElement("div");
    list.className = "mail-list";
    const more = document.createElement("button");
    more.type = "button";
    more.className = "action-button";
    panel.append(list, more);
    view.append(panel);
    let cursor = null;
    async function load() {
      more.disabled = true;
      more.textContent = "读取中…";
      try {
        const query = cursor ? "?before=" + encodeURIComponent(cursor) : "";
        const resource = await apiRequest(`/api/v1/game/${encodeURIComponent(characterId)}/rewards${query}`);
        if (!panel.isConnected || actionPending) return;
        if (version !== resource.state_version || version !== state.stateVersion) {
          await syncServerState();
          if (panel.isConnected) renderFeature("mail");
          return;
        }
        for (const reward of resource.rewards) {
          const row = document.createElement("article");
          row.className = "mail-row";
          const label = pendingRewardLabel(reward);
          const claim = document.createElement("button");
          claim.type = "button";
          claim.className = "action-button";
          claim.textContent = "取回背包";
          claim.addEventListener("click", () => confirmAction({
            action: "reward.claim", version, payload: { delivery_id: reward.delivery_id },
          }, "取回战利品", `将${label}放进背包？若容量不足，物品仍会保留。`));
          row.append(label, claim);
          list.append(row);
        }
        cursor = resource.next_cursor;
        more.hidden = !cursor;
        more.textContent = "查看更多待领战利品";
        if (!list.childElementCount) panel.remove();
      } catch (error) {
        more.textContent = "读取失败，点击重试";
      } finally {
        more.disabled = false;
      }
    }
    more.addEventListener("click", load);
    void load();
  }

  function renderMail(view, page, version) {
    if (state.guide?.outstanding?.pending) addPendingRewards(view, version);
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
      if (!entries.length) list.textContent = serviceHint(feature) || "当前地点暂无" + title + "。";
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
    els.featureDescription.textContent = copy[feature] || "此功能暂未开放。";
    els.featureContent.replaceChildren();
    const hint = serverReady && serviceHint(feature);
    if (hint) {
      els.featureDescription.textContent = hint;
      if (state.guide.services[feature].status === "elsewhere") els.featureContent.append(viewLink("travel", "查看路线"));
      if (feature === "bank") return;
    }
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
      sortControls.disabled = readOnlyBag() || busy || total < 2;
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
            <b>× ${escapeHtml(stack.quantity_text ?? stack.quantity)} · 可用 ${escapeHtml(availableQuantity(stack))}</b>`;
          const drop = item.querySelector(".bag-drop");
          drop.disabled = actionPending;
          drop.addEventListener("click", () => confirmDrop(stack, group, page.state_version));
          drop.hidden = readOnlyBag() || availableQuantity(stack) === "0";
          if (!drop.hidden) addItemUseButton(item, stack, group, page.state_version);
          if (!readOnlyBag()) addEquipmentButton(item, stack, page.state_version);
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
      <b>可用 ${escapeHtml(available)} / ${escapeHtml(stack.quantity_text ?? stack.quantity)}</b>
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
      confirmAction({ action: actionName, payload: { stack_id: stack.id, quantity }, version: state.stateVersion },
        "确认" + label, `${label}${name} × ${text}？制作材料只从背包扣除。`);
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
    if (busyRun() && feature !== "home") feature = "home";
    if (state.activeBattleId && !["home", "tactics"].includes(feature)) feature = "tactics";
    if (feature === "mail" || feature === "board") pageCursors[feature].length = 0;
    if (feature === "mail") openMailId = null;
    state.activeView = feature;
    location.hash = feature === "home" ? "" : feature;
    closePanel();
    const isLog = feature === "home" || feature === "explore";
    els.adventureView.hidden = !isLog;
    els.placeholder.hidden = isLog;
    els.controls.hidden = feature !== "explore";
    els.guide.hidden = feature === "explore";
    if (isLog && state.logs.length) els.log.scrollTop = els.log.scrollHeight;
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
    const initial = replaceLogs || state.stateVersion == null;
    let response;
    let direction = initial ? "latest" : "after";
    do {
      const cursor = direction === "latest" ? { log_latest: 1 } : { log_after: state.nextLogCursor };
      const query = new URLSearchParams({ ...cursor, log_limit: 100, include_inventory: 0, include_guide: 1 });
      response = await apiRequest(`/api/v1/game/${encodeURIComponent(characterId)}/state?${query}`);
      if (!Array.isArray(response.logs) || !response.state?.character || !response.state.hp || !response.state.location
          || (response.has_newer_logs && response.next_log_cursor <= state.nextLogCursor)) {
        throw new ApiError("INVALID_RESPONSE", "服务端冒险状态或日志不完整。");
      }
      mergeLogPage(response, direction);
      direction = "after";
    } while (response.has_newer_logs);
    const snapshot = response.state;
    state.guide = snapshot.guide;
    state.recovery = snapshot.recovery;
    state.adventure = snapshot.adventure || null;
    const enteringBattle = snapshot.active_battle_id && state.activeBattleId !== snapshot.active_battle_id;
    state.activeBattleId = snapshot.active_battle_id || null;
    syncedAt = performance.now();
    if (busyRun() && !["home", "bag", "character"].includes(state.activeView)) showView("home");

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

    const needsRefresh = !serverReady || previousVersion !== state.stateVersion;
    serverReady = true;
    if (enteringBattle && state.activeView !== "tactics") showView("tactics");
    renderAll();
    if (initial) els.log.scrollTop = els.log.scrollHeight;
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
      if (["STATE_VERSION_CONFLICT", "NETWORK_ERROR", "RUN_CHANGED", "ROUND_NOT_DUE", "ADVENTURE_IN_PROGRESS",
        "SITE_CHANGED", "INCOME_ACTIVITY_CHANGED", "QUEST_CHANGED", "CRAFT_RECIPE_CHANGED", "SHOP_OFFER_CHANGED",
        "TRAVEL_ROUTE_CHANGED", "REST_CHANGED", "BATTLE_TURN_CONFLICT", "BATTLE_IN_PROGRESS",
        "ENCOUNTER_CHANGED"].includes(error.code) || error.status >= 500) {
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

  function startExploration() {
    const site = chosenSite();
    if (!serverReady || actionPending || readOnlyBag() || !site?.available) return;
    const rounds = Number(els.rounds.value);
    const payload = { kind: "explore", site_id: site.site_id, preview_version: site.preview_version, rounds,
      recovery: selectedRecovery() };
    confirmAction({ action: "adventure.start", payload, version: state.stateVersion },
      "探索 · " + site.name, siteDescription(site) + "。" + planText(site.duration_seconds, rounds) + recoveryPlan());
  }

  function handleAction(event) {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const actionName = button.dataset.action;
    if (actionName === "tactic") {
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
    if (result && ["travel.move", "adventure.start", "recovery.return"].includes(task.action)) showView("home");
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
  els.earlier.addEventListener("click", loadEarlierLogs);
  for (const select of [els.site, els.rounds, els.threshold, els.autoRest]) select.addEventListener("change", () => {
    renderExplorationOptions();
    renderStatus();
  });
  els.stop.addEventListener("click", () => {
    const run = state.adventure?.run;
    if (!busyRun() || actionPending) return;
    confirmAction({ action: "adventure.stop", payload: runKeys(run), version: state.stateVersion },
      "停止" + run.name, "保留已结算收益。未到期的本轮会取消，已到期则先结算本轮。");
  });
  els.sync.addEventListener("click", () => {
    if (serverReady) void resolveCurrentRound();
    else void syncServerState().catch(() => markServerUnavailable("请稍后重试。"));
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) window.clearTimeout(countdownTimer);
    else if (!actionPending) void syncServerState().catch(() => markServerUnavailable("无法恢复行动，请重试。"));
  });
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
