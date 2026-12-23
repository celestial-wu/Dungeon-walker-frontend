(() => {
  "use strict";

  const logout = document.getElementById("logout-button");
  const buttons = [...document.querySelectorAll(".feature-button")];
  const returnButton = document.querySelector(".return-to-adventure");
  const characterPanel = document.getElementById("character-panel");
  const characterToggle = document.querySelector(".mobile-character");
  const moreButton = document.querySelector(".more-button");
  const mobile = window.matchMedia("(max-width: 760px)");
  const adventurePanel = document.querySelector(".adventure-panel");
  const adventureView = document.getElementById("adventure-view");
  const placeholder = document.getElementById("feature-placeholder");
  const featureTitle = document.getElementById("feature-title");
  const featureDescription = document.getElementById("feature-description");
  const featurePanel = document.getElementById("feature-panel");
  const featurePanelTitle = document.getElementById("feature-panel-title");
  const featurePanelContent = document.getElementById("feature-panel-content");
  const featurePanelClose = document.getElementById("feature-panel-close");
  const detailToggle = document.getElementById("log-detail-toggle");
  const detailEntries = document.querySelectorAll(".log-detail");
  const explorationControls = document.getElementById("exploration-controls");
  const startExplorationButton = document.getElementById("start-exploration");
  const explorationStatus = document.getElementById("exploration-status");
  const explorationStatusTitle = document.getElementById("exploration-status-title");
  const explorationStatusDetail = document.getElementById("exploration-status-detail");
  const explorationProgress = document.getElementById("exploration-progress");
  const explorationPercent = document.getElementById("exploration-percent");
  const logEntries = document.querySelector('[role="log"]');
  const characterId = document.body.dataset.characterId || "unknown";
  const storageKey = "dungeon-walker-game-demo-v1-" + characterId;
  const detailStorageKey = "dungeon-walker-log-details-v1-" + characterId;
  const explorationDuration = 8000;
  let currentView = "home";
  let openPanel = null;
  let explorationTimer = null;
  const featureCopy = {
    tactics: "整理战斗准备、行动顺序与战术选择。",
    rest: "选择休息方式，恢复生命和冒险资源。",
    income: "利用你的专长，在城镇中换取报酬。",
    bank: "管理旅途中获得的金币与存款。",
    shop: "浏览装备、药剂和旅途补给。",
    workshop: "使用材料制作或改良冒险装备。",
    guild: "查看组织关系、声望与相关事务。",
    arena: "参与竞技挑战，检验你的战斗准备。",
    training: "训练技能，为接下来的成长做好准备。",
    quests: "追踪委托、目标与冒险进度。",
    board: "阅读公会招募信息与各地传闻。",
    party: "查看队伍成员与协作安排。",
    travel: "选择新的地区，规划下一段旅程。",
    mail: "查看系统通知与收到的冒险来信。",
  };

  function loadState() {
    try {
      const stored = JSON.parse(window.localStorage.getItem(storageKey) || "null");
      if (stored && stored.version === 1 && Array.isArray(stored.inventory)) {
        return {
          version: 1,
          wounds: Number.isFinite(stored.wounds) ? Math.max(0, Math.min(3, Math.floor(stored.wounds))) : 0,
          inventory: stored.inventory.filter((item) => item && typeof item.name === "string" && Number.isFinite(item.quantity)),
          exploration: stored.exploration && Number.isFinite(stored.exploration.startedAt)
            ? stored.exploration
            : null,
        };
      }
    } catch (_) {
      // Invalid or unavailable local storage falls back to a fresh demo state.
    }
    return { version: 1, wounds: 0, inventory: [], exploration: null };
  }

  const state = loadState();

  function saveState() {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(state));
    } catch (_) {
      // The current interaction remains usable when storage is unavailable.
    }
  }

  function setMenuOpen(open) {
    moreButton.setAttribute("aria-expanded", String(open));
    moreButton.querySelector("span").textContent = open ? "收起" : "更多";
  }

  function setCharacterOpen(open) {
    characterToggle.setAttribute("aria-expanded", String(open));
  }

  function updateNavigation() {
    const selected = openPanel || currentView;
    buttons.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.feature === selected));
    });
  }

  function readDetailPreference() {
    try {
      return window.localStorage.getItem(detailStorageKey) === "true";
    } catch (_) {
      return false;
    }
  }

  function setLogDetailsVisible(visible, persist = true) {
    detailEntries.forEach((entry) => {
      entry.hidden = !visible;
    });
    if (detailToggle) {
      detailToggle.setAttribute("aria-expanded", String(visible));
      detailToggle.textContent = "机制明细：" + (visible ? "显示" : "隐藏");
    }
    if (persist) {
      try {
        window.localStorage.setItem(detailStorageKey, String(visible));
      } catch (_) {
        // Keep the current page interaction available without storage.
      }
    }
  }

  function appendLog(message, className = "") {
    const entry = document.createElement("p");
    if (className) entry.className = className;
    entry.textContent = message;
    logEntries.append(entry);
    logEntries.scrollTop = logEntries.scrollHeight;
  }

  function renderBagPanel() {
    featurePanelTitle.textContent = "背包";
    featurePanelContent.replaceChildren();
    const summary = document.createElement("p");
    summary.className = "bag-summary";
    const total = state.inventory.reduce((sum, item) => sum + item.quantity, 0);
    summary.textContent = `物品 ${total} 件`;
    featurePanelContent.append(summary);

    if (state.inventory.length === 0) {
      const empty = document.createElement("div");
      empty.className = "bag-empty";
      empty.textContent = "背包暂时是空的。完成探索后，发现的物品会出现在这里。";
      featurePanelContent.append(empty);
      return;
    }

    const list = document.createElement("ul");
    list.className = "bag-list";
    state.inventory.forEach((item) => {
      const row = document.createElement("li");
      row.className = "bag-item";
      const name = document.createElement("strong");
      name.textContent = item.name;
      const detail = document.createElement("span");
      detail.textContent = `${item.description || "探索发现"} · 数量 ${item.quantity}`;
      row.append(name, detail);
      list.append(row);
    });
    featurePanelContent.append(list);
  }

  function renderCharacterWounds() {
    document.querySelectorAll(".character-wounds-value").forEach((element) => {
      element.textContent = String(state.wounds);
    });
  }

  function renderCharacterPanel() {
    featurePanelTitle.textContent = "角色";
    const sheet = characterPanel.querySelector(".character-sheet").cloneNode(true);
    featurePanelContent.replaceChildren(sheet);
    renderCharacterWounds();
  }

  function openFeaturePanel(feature) {
    if (openPanel === feature) {
      openPanel = null;
      featurePanel.hidden = true;
      adventurePanel.classList.remove("with-feature-panel");
      updateNavigation();
      return;
    }
    if (currentView !== "home" && currentView !== "explore") {
      currentView = "home";
      adventureView.hidden = false;
      placeholder.hidden = true;
      explorationControls.hidden = true;
    }
    openPanel = feature;
    adventurePanel.classList.add("with-feature-panel");
    featurePanel.hidden = false;
    if (feature === "bag") renderBagPanel();
    else renderCharacterPanel();
    updateNavigation();
  }

  function showFeature(button) {
    const feature = button.dataset.feature;
    setMenuOpen(false);
    if (feature === "bag" || feature === "character") {
      openFeaturePanel(feature);
      return;
    }

    openPanel = null;
    featurePanel.hidden = true;
    adventurePanel.classList.remove("with-feature-panel");
    currentView = feature;
    const showLog = feature === "home" || feature === "explore";
    adventureView.hidden = !showLog;
    placeholder.hidden = showLog;
    explorationControls.hidden = feature !== "explore";
    if (!showLog) {
      featureTitle.textContent = button.textContent.trim();
      featureDescription.textContent = featureCopy[feature] || "查看当前冒险相关信息。";
    }
    updateNavigation();
  }

  function renderExplorationStatus() {
    const expedition = state.exploration;
    const running = expedition && expedition.status === "running";
    startExplorationButton.disabled = Boolean(running);
    startExplorationButton.textContent = running ? "探索中…" : "开始探索";
    if (!expedition) {
      explorationStatus.hidden = true;
      return;
    }

    explorationStatus.hidden = false;
    if (!running) {
      explorationStatusTitle.textContent = "探索完成";
      explorationStatusDetail.textContent = "发现物品，结果已写入日志和背包";
      explorationProgress.value = 100;
      explorationPercent.textContent = "100%";
      return;
    }

    const elapsed = Date.now() - expedition.startedAt;
    const progress = Math.max(0, Math.min(100, Math.floor((elapsed / expedition.durationMs) * 100)));
    explorationStatusTitle.textContent = "正在探索";
    explorationStatusDetail.textContent = "搜索旧路与断塔周边";
    explorationProgress.value = progress;
    explorationPercent.textContent = `${progress}%`;
    if (progress >= 100) completeExploration();
  }

  function completeExploration() {
    if (!state.exploration || state.exploration.status !== "running") return;
    state.exploration.status = "complete";
    const item = state.inventory.find((entry) => entry.id === "old-coin");
    if (item) item.quantity += 1;
    else state.inventory.push({ id: "old-coin", name: "旧铜币", quantity: 1, description: "沿河谷探索发现" });
    saveState();
    appendLog("你在河滩的碎石间找到一枚旧铜币。", "log-note");
    if (openPanel === "bag") renderBagPanel();
    renderExplorationStatus();
  }

  function startExploration() {
    if (state.exploration && state.exploration.status === "running") return;
    state.exploration = { status: "running", startedAt: Date.now(), durationMs: explorationDuration };
    saveState();
    appendLog("你开始沿河谷搜索旧路与断塔周边。", "log-arrival");
    renderExplorationStatus();
    if (explorationTimer) window.clearInterval(explorationTimer);
    explorationTimer = window.setInterval(renderExplorationStatus, 100);
  }

  buttons.forEach((button) => button.addEventListener("click", () => showFeature(button)));
  returnButton.addEventListener("click", () => {
    const home = document.querySelector('[data-feature="home"]');
    showFeature(home);
    home.focus();
  });
  featurePanelClose.addEventListener("click", () => {
    openPanel = null;
    featurePanel.hidden = true;
    adventurePanel.classList.remove("with-feature-panel");
    updateNavigation();
  });
  moreButton.addEventListener("click", () => {
    setMenuOpen(moreButton.getAttribute("aria-expanded") !== "true");
  });
  characterToggle.addEventListener("click", () => {
    const open = characterToggle.getAttribute("aria-expanded") !== "true";
    setCharacterOpen(open);
  });
  startExplorationButton.addEventListener("click", startExploration);
  if (detailToggle) {
    detailToggle.addEventListener("click", () => {
      const visible = detailToggle.getAttribute("aria-expanded") === "true";
      setLogDetailsVisible(!visible);
    });
    setLogDetailsVisible(readDetailPreference(), false);
  }
  mobile.addEventListener("change", () => {
    setMenuOpen(false);
    setCharacterOpen(false);
  });
  if (logout) {
    logout.addEventListener("click", async () => {
      logout.disabled = true;
      try {
        await fetch("/api/v1/auth/logout", { method: "POST" });
      } catch (_) {}
      window.location.assign("/login");
    });
  }

  updateNavigation();
  renderCharacterWounds();
  renderExplorationStatus();
  if (state.exploration && state.exploration.status === "running") {
    explorationTimer = window.setInterval(renderExplorationStatus, 100);
  }
})();
