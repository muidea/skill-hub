const samples = {
  quickstart: {
    code: `# 1. 安装
curl -s https://raw.githubusercontent.com/muidea/skill-hub/master/scripts/install-latest.sh | bash

# 2. 在项目目录初始化并创建首个 skill
skill-hub init && skill-hub create my-first-skill --description "Project coding guidelines"

# 3. 查看托管状态（首次结果）
skill-hub status`,
    resultTitle: "首次结果 · skill-hub status",
    resultContext: "~/my-project",
    result: `检查技能状态...
项目路径: ~/my-project
启用技能数: 1

=== 技能状态 ===
ID             本地版本    状态
-------------------------
my-first-skill 1.0.0   ⚠️ modified`,
  },
  multirepo: {
    code: `# 1. 连接远程技能仓库并同步索引
skill-hub init <git-url> && skill-hub repo sync --json

# 2. 在项目中启用并分发（支持 --global 全局启用）
skill-hub use git-expert && skill-hub apply
skill-hub use git-expert --global && skill-hub apply --global

# 3. 将项目改进安全反馈回默认仓库
skill-hub feedback --pattern git-expert --force
skill-hub push --dry-run --json`,
    resultTitle: "多仓库与全局 · status",
    resultContext: "~/my-project & ~/.agents",
    result: `检查技能状态...
项目路径: ~/my-project
启用技能数: 1

=== 技能状态 ===
ID         本地版本  状态
-------------------------
git-expert 1.2.0     ✅ synced

全局目标: codex, opencode, claude, agy (4/4 synced)`,
  },
  agent: {
    code: `# CLI 客户端统一使用 --json，stdout 仅输出单个 JSON 文档
skill-hub init --json
skill-hub project register --request-id setup-001 --json
skill-hub project register --query --request-id setup-001 --json

# 自动化状态、拉取诊断与工程审计
skill-hub status --json
skill-hub pull --json
skill-hub dedupe . --canonical .agents/skills --json
skill-hub lint . --paths --project-root "$PWD" --json`,
    resultTitle: "Agent JSON · stdout 合同",
    resultContext: "--json",
    result: `{
  "request_id": "setup-001",
  "status": "succeeded",
  "executed": true,
  "result": {
    "project_path": "~/my-project",
    "created": true,
    "skill_count": 0
  }
}`,
  },
  service: {
    code: `# 1. 启动独立 daemon（默认监听 http://127.0.0.1:5525）
skill-hubd

# 2. 在 Linux 注册为当前用户的 systemd 服务
skill-hubd service install --port 5525
skill-hubd service status && skill-hubd service restart

# 3. 检测并升级已安装的 skill-hub 与 skill-hubd
skill-hub upgrade --check
skill-hub upgrade --yes`,
    resultTitle: "Daemon & Service · 5525",
    resultContext: "127.0.0.1:5525",
    result: `skill-hubd.service - Skill Hub Local Daemon
  Active: active (running)
  Listen: http://127.0.0.1:5525
  Catalog: /
  Admin:   /admin.html
  Bridge:  CLI 自动优先连接本地服务`,
  },
};

const header = document.querySelector(".site-header");
const navLinks = Array.from(document.querySelectorAll(".main-nav a"));
const tablist = document.querySelector(".code-tabs");
const tabs = Array.from(document.querySelectorAll(".code-tab"));
const panelBody = document.querySelector("#code-panel-body");
const codeSample = document.querySelector("#code-sample");
const resultTitle = document.querySelector("#result-title");
const resultContext = document.querySelector("#result-context");
const resultSample = document.querySelector("#result-sample");
const copyButton = document.querySelector(".copy-button");
const copyLabel = copyButton?.querySelector(".copy-label");
let copyResetTimer = null;

function setHeaderState() {
  header?.setAttribute("data-elevated", String(window.scrollY > 12));
}

function setCopyLabel(text) {
  if (copyLabel) {
    copyLabel.textContent = text;
  }
}

function setActiveTab(tab, shouldFocus = false) {
  const key = tab.dataset.code;
  const entry = key ? samples[key] : null;
  if (!entry || !codeSample) {
    return;
  }

  tabs.forEach((item) => {
    const active = item === tab;
    item.classList.toggle("active", active);
    item.setAttribute("aria-selected", String(active));
    item.tabIndex = active ? 0 : -1;
  });

  if (panelBody && tab.id) {
    panelBody.setAttribute("aria-labelledby", tab.id);
  }

  codeSample.textContent = entry.code;
  if (resultTitle) resultTitle.textContent = entry.resultTitle;
  if (resultContext) resultContext.textContent = entry.resultContext;
  if (resultSample) resultSample.textContent = entry.result;
  setCopyLabel("复制");

  if (shouldFocus) {
    tab.focus();
  }
}

function fallbackCopyText(text) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "-9999px";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } finally {
    textarea.remove();
  }
  return ok;
}

async function copyCode() {
  if (!codeSample || !copyButton) {
    return;
  }

  const text = codeSample.textContent || "";
  let copied = false;
  if (window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      copied = fallbackCopyText(text);
    }
  } else {
    copied = fallbackCopyText(text);
  }

  setCopyLabel(copied ? "已复制" : "复制失败");
  if (copyResetTimer) window.clearTimeout(copyResetTimer);
  copyResetTimer = window.setTimeout(() => {
    setCopyLabel("复制");
  }, 1600);
}

function handleTabKeydown(event) {
  const currentIndex = tabs.indexOf(document.activeElement);
  if (currentIndex === -1) return;

  let nextIndex = null;
  if (event.key === "ArrowRight") {
    nextIndex = (currentIndex + 1) % tabs.length;
  } else if (event.key === "ArrowLeft") {
    nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
  } else if (event.key === "Home") {
    nextIndex = 0;
  } else if (event.key === "End") {
    nextIndex = tabs.length - 1;
  }

  if (nextIndex !== null) {
    event.preventDefault();
    setActiveTab(tabs[nextIndex], true);
  }
}

function setupScrollSpy() {
  const targets = navLinks
    .map((link) => {
      const id = link.getAttribute("href")?.replace(/^#/, "");
      const el = id ? document.getElementById(id) : null;
      return el ? { link, el } : null;
    })
    .filter(Boolean);

  if (!targets.length) return;

  function setActiveNav(activeId) {
    targets.forEach(({ link, el }) => {
      const active = el.id === activeId;
      link.classList.toggle("is-active", active);
      if (active) {
        link.setAttribute("aria-current", "location");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  function updateActiveByScroll() {
    const marker = 120;
    let current = "";
    for (const { el } of targets) {
      const top = el.getBoundingClientRect().top;
      if (top <= marker) {
        current = el.id;
      }
    }
    setActiveNav(current);
  }

  window.addEventListener("scroll", updateActiveByScroll, { passive: true });
  updateActiveByScroll();
}

window.addEventListener("scroll", setHeaderState, { passive: true });
tabs.forEach((tab) => tab.addEventListener("click", () => setActiveTab(tab)));
tablist?.addEventListener("keydown", handleTabKeydown);
copyButton?.addEventListener("click", copyCode);
setHeaderState();
setupScrollSpy();
