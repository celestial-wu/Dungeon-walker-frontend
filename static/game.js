(() => {
  "use strict";
  const logout = document.getElementById("logout-button");
  const buttons = document.querySelectorAll(".feature-button");
  const returnButton = document.querySelector(".return-to-adventure");
  const characterPanel = document.getElementById("character-panel");
  const characterToggle = document.querySelector(".mobile-character");
  const characterButton = document.querySelector('[data-feature="character"]');
  const moreButton = document.querySelector(".more-button");
  const mobile = window.matchMedia("(max-width: 760px)");
  const adventureView = document.getElementById("adventure-view");
  const placeholder = document.getElementById("feature-placeholder");
  const featureTitle = document.getElementById("feature-title");
  const featureDescription = document.getElementById("feature-description");
  const detailToggle = document.getElementById("log-detail-toggle");
  const detailEntries = document.querySelectorAll(".log-detail");
  const characterId = document.body.dataset.characterId || "unknown";
  const detailStorageKey = "dungeon-walker-log-details-v1-" + characterId;
  let activeView = document.querySelector('.feature-button[aria-pressed="true"]');
  const featureCopy = {
    bag: "在这里查看装备、补给和冒险途中收集的物品。",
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

  function setMenuOpen(open) {
    moreButton.setAttribute("aria-expanded", String(open));
    moreButton.querySelector("span").textContent = open ? "收起" : "更多";
  }

  function setCharacterOpen(open) {
    characterToggle.setAttribute("aria-expanded", String(open));
    const selected = open ? characterButton : activeView;
    buttons.forEach((item) => item.setAttribute("aria-pressed", String(item === selected)));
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
        // 本地存储不可用时，当前页面内的切换仍然有效。
      }
    }
  }

  function showFeature(button) {
    const feature = button.dataset.feature;
    setMenuOpen(false);
    if (feature === "character") {
      if (mobile.matches) {
        setCharacterOpen(characterToggle.getAttribute("aria-expanded") !== "true");
      } else {
        characterPanel.scrollTop = 0;
        characterPanel.focus();
      }
      return;
    }
    activeView = button;
    setCharacterOpen(false);
    const showLog = feature === "explore" || feature === "home";
    adventureView.hidden = !showLog;
    placeholder.hidden = showLog;
    if (!showLog) {
      featureTitle.textContent = button.textContent.trim();
      featureDescription.textContent = featureCopy[feature];
    }
  }

  buttons.forEach((button) => button.addEventListener("click", () => showFeature(button)));
  returnButton.addEventListener("click", () => {
    const explore = document.querySelector('[data-feature="explore"]');
    showFeature(explore);
    explore.focus();
  });
  moreButton.addEventListener("click", () => {
    setMenuOpen(moreButton.getAttribute("aria-expanded") !== "true");
  });
  characterToggle.addEventListener("click", () => showFeature(characterButton));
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
        await fetch("/api/v1/auth/logout", {method: "POST"});
      } catch (_) {}
      window.location.assign("/login");
    });
  }
})();
