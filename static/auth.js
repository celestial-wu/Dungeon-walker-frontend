(() => {
  "use strict";
  const form = document.getElementById("auth-form");
  if (!form) return;
  const status = document.getElementById("auth-status");
  const switchButton = document.getElementById("auth-switch");
  const eyebrow = document.getElementById("auth-eyebrow");
  const title = document.getElementById("auth-title");
  const subtitle = document.getElementById("auth-subtitle");
  const submit = document.getElementById("auth-submit");
  const switchText = document.getElementById("auth-switch-text");
  let registerMode = new URLSearchParams(window.location.search).get("mode") === "register";

  function renderMode(clearStatus = false) {
    eyebrow.textContent = registerMode ? "BEGIN YOUR JOURNEY" : "WELCOME BACK";
    title.textContent = registerMode ? "创建账号" : "登录";
    subtitle.textContent = registerMode ? "保存你的角色与冒险进度" : "进入你的冒险者档案";
    submit.innerHTML = registerMode ? "创建账号 <span aria-hidden=\"true\">✦</span>" : "登录 <span aria-hidden=\"true\">→</span>";
    switchText.textContent = registerMode ? "已经有账号？" : "还没有账号？";
    switchButton.textContent = registerMode ? "返回登录" : "立即注册";
    document.getElementById("password").autocomplete = registerMode ? "new-password" : "current-password";
    if (clearStatus) {
      status.textContent = "";
      status.classList.remove("error");
    }
  }

  switchButton.addEventListener("click", () => {
    registerMode = !registerMode;
    renderMode(true);
    window.history.replaceState({}, "", registerMode ? "/login?mode=register" : "/login");
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    status.textContent = "";
    status.classList.remove("error");
    submit.disabled = true;
    submit.textContent = registerMode ? "正在创建…" : "正在登录…";
    try {
      const response = await fetch(registerMode ? "/api/v1/auth/register" : "/api/v1/auth/login", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({username: form.username.value.trim(), password: form.password.value}),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "操作失败，请重试");
      window.location.assign("/characters");
    } catch (error) {
      status.textContent = error.message || "操作失败，请重试";
      status.classList.add("error");
    } finally {
      submit.disabled = false;
      renderMode();
    }
  });

  renderMode(true);
})();
