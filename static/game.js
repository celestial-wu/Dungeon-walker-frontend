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
    logout: document.getElementById("logout-button"),
    returnButton: document.querySelector(".return-to-adventure"),
  };
  const copy = {
    tactics: "选择冒险中的战术倾向。战斗结算接入后会使用这项设置。",
    rest: "在允许休息的地点恢复生命与伤势。",
    travel: "选择目的地。旅行条件和结算由服务端校验。",
  };

  const preferences = loadUiPreferences();
  let state = initialState();
  let csrfToken = bootstrap.csrf_token || "";
  let serverReady = false;
  let actionPending = false;
  let syncPromise = null;
  let pendingConfirm = null;
  let panelReturnView = "home";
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
    if (detail.action === "travel.move") {
      return `旅行 ${detail.travel_minutes} 分钟 · ${detail.time_of_day === "day" ? "白昼" : "入夜"}`;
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
    document.querySelectorAll(".health strong").forEach((item) => {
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

  function row(name, detail, button) {
    return '<div class="table-row"><div><strong>' + name + "</strong><span>" + detail + "</span></div>" + (button || "") + "</div>";
  }

  function setServerButtonsDisabled() {
    const selector = '[data-action="short-rest"], [data-action="long-rest"], [data-action="tactic"], [data-action="travel"]';
    document.querySelectorAll(selector).forEach((button) => {
      button.disabled = !serverReady || actionPending;
    });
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
  }

  function renderTravel(container) {
    const destinations = Object.values(locations).filter((place) => place.id !== state.currentLocationId);
    container.append(section(
      "可前往地点",
      destinations.map((place) => {
        const minimumLevel = Number(place.level) || 1;
        const locked = state.character.level < minimumLevel;
        const detail = [place.region, "等级 " + minimumLevel, place.risk].filter(Boolean).join(" · ");
        const travelButton = locked
          ? '<button type="button" class="action-button" disabled>等级不足</button>'
          : action("旅行", "travel", place.id);
        return row(escapeHtml(place.name), escapeHtml(detail), travelButton);
      }).join("") || '<p class="muted">当前没有其他目的地。</p>',
    ));
    container.addEventListener("click", handleAction);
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
    const renderers = { rest: renderRest, tactics: renderTactics, travel: renderTravel };
    (renderers[feature] || renderPendingFeature)(els.featureContent);
    setServerButtonsDisabled();
  }

  function renderBag() {
    const panel = els.panelContent;
    panel.innerHTML = `
      <div class="bag-summary">
        <strong></strong>
        <span role="status"></span>
        <button class="action-button" type="button">刷新</button>
      </div>
      <ul class="bag-list" aria-label="背包物品"></ul>
      <button type="button" class="action-button bag-more" hidden>加载更多</button>`;
    panel.scrollTop = 0;
    const status = panel.querySelector('[role="status"]');
    const refresh = panel.querySelector(".bag-summary button");
    const list = panel.querySelector(".bag-list");
    const more = panel.querySelector(".bag-more");
    let cursor = null;

    async function loadPage() {
      refresh.disabled = more.disabled = true;
      status.textContent = "正在读取背包…";
      const query = new URLSearchParams({ limit: "20" });
      if (cursor) query.set("after", cursor);
      try {
        const page = await apiRequest(`/api/v1/game/${encodeURIComponent(characterId)}/inventory?${query}`);
        // A later refresh or a switch to the character panel may have replaced this list.
        if (!list.isConnected || els.panel.hidden) return;
        if (!Array.isArray(page.inventory) || !Number.isInteger(page.currency?.copper_total)) {
          throw new ApiError("INVALID_RESPONSE", "无法读取背包数据。");
        }
        state.copperTotal = page.currency.copper_total_text ?? page.currency.copper_total;
        renderSidebar();
        const start = list.childElementCount;
        list.insertAdjacentHTML("beforeend", page.inventory.map((stack, index) => (
          '<li class="bag-item"><span>第 ' + (start + index + 1) + ' 组'
          + (stack.display?.type ? ' · ' + escapeHtml(stack.display.type) : '') + '</span>'
          + '<strong>' + escapeHtml(stack.display?.name ?? stack.item_id) + '</strong>'
          + '<b>× ' + escapeHtml(stack.quantity_text ?? stack.quantity) + '</b></li>'
        )).join(""));
        status.textContent = "已显示 " + list.childElementCount + " / " + page.total_stacks + " 组";
        if (!page.total_stacks) list.innerHTML = '<li class="bag-empty">背包里还没有物品。</li>';
        cursor = page.next_cursor;
        more.hidden = !page.has_more;
        more.textContent = "加载更多";
      } catch (error) {
        if (!list.isConnected || els.panel.hidden) return;
        if (cursor && error.code === "STATE_VERSION_CONFLICT") {
          showToast("角色状态已变化，正在重新读取背包。");
          try {
            await syncServerState();
          } catch (_) {
            markServerUnavailable("冒险状态同步失败，切回页面时会重试。");
          }
          if (list.isConnected && !els.panel.hidden) renderBag();
          return;
        }
        status.textContent = error.message || "背包读取失败。";
        more.hidden = false;
        more.textContent = "重试";
      } finally {
        refresh.disabled = more.disabled = false;
      }
    }

    refresh.addEventListener("click", renderBag);
    more.addEventListener("click", loadPage);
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
    state.activeView = feature;
    location.hash = feature === "home" ? "" : feature;
    closePanel();
    const isLog = feature === "home" || feature === "explore";
    els.adventureView.hidden = !isLog;
    els.placeholder.hidden = isLog;
    els.controls.hidden = feature !== "explore";
    if (!isLog) renderFeature(feature);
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
    state.copperTotal = snapshot.currency?.copper_total_text ?? snapshot.currency?.copper_total ?? null;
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
    serverReady = true;
    renderAll();
    refreshVisibleFeature();
    if (state.activeView === "bag" && previousVersion !== null && previousVersion !== state.stateVersion) {
      renderBag();
    }

    if (previousLevel !== state.character.level && previousLevel > 0) {
      window.location.reload();
    }
  }

  function newIdempotencyKey() {
    if (window.crypto?.randomUUID) return window.crypto.randomUUID();
    return "game-" + Date.now() + "-" + Math.random().toString(16).slice(2);
  }

  async function submitGameAction(actionName, payload) {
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
        await syncServerState();
        stateSynced = true;
      } catch (_) {
        markServerUnavailable("操作已提交，但状态同步失败。切回页面时会再次尝试同步。");
      }
      if (stateSynced) {
        if (result.result?.message) showToast(result.result.message);
        else showToast("操作已完成，状态已同步。");
      }
      return result;
    } catch (error) {
      showToast(error.message || "操作未完成。");
      if (error.code === "STATE_VERSION_CONFLICT" || error.code === "NETWORK_ERROR" || error.status >= 500) {
        try {
          await syncServerState();
        } catch (_) {
          markServerUnavailable("无法重新读取服务端状态。切回页面时会再次尝试同步。");
        }
      }
      return null;
    } finally {
      actionPending = false;
      renderAll();
      refreshVisibleFeature();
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
    } else if (actionName === "travel") {
      confirmTravel(button.dataset.id);
    }
  }

  function confirmTravel(destinationId) {
    const destination = locations[destinationId];
    if (!destination) return;
    pendingConfirm = { destinationId };
    els.dialogTitle.textContent = "确认旅行";
    els.dialogMessage.textContent = "确认前往" + destination.name + "吗？服务端将校验路线和等级，并更新地点与时段。";
    if (els.dialog && typeof els.dialog.showModal === "function") {
      els.dialog.showModal();
    } else if (window.confirm(els.dialogMessage.textContent)) {
      void executeConfirm();
    }
  }

  async function executeConfirm() {
    if (!pendingConfirm) return;
    const task = pendingConfirm;
    pendingConfirm = null;
    const result = await submitGameAction("travel.move", { destination_id: task.destinationId });
    if (result) showView("home");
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
    if (!els.placeholder.hidden && state.activeView !== "bag" && state.activeView !== "character") {
      renderFeature(state.activeView);
    }
  }

  function markServerUnavailable(message) {
    serverReady = false;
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
      else if (state.activeView !== "bag") showView(state.activeView);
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
