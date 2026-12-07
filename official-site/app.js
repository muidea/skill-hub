const samples = {
  quickstart: `# 1. 安装
curl -s https://raw.githubusercontent.com/muidea/skill-hub/master/scripts/install-latest.sh | bash

# 2. 在项目目录初始化并创建首个 skill
skill-hub init && skill-hub create my-first-skill --description "Project coding guidelines"

# 3. 查看托管状态（首次结果）
skill-hub status`,
  multirepo: `# 连接已有 Git 技能仓库并同步
skill-hub init <git-url>
skill-hub repo sync --json
skill-hub list

# 在当前项目启用并应用 skill
skill-hub use git-expert
skill-hub apply
skill-hub status

# 应用到本机全局（Codex / OpenCode / Claude / AGY）
skill-hub use git-expert --global
skill-hub apply --global

# 将项目改进安全反馈回默认仓库
skill-hub feedback --pattern git-expert --dry-run
skill-hub feedback --pattern git-expert --force
skill-hub push --dry-run --json`,
  agent: `# CLI 客户端统一使用 --json，stdout 仅输出单个 JSON 文档
skill-hub init --json
skill-hub project register --request-id project-setup-001 --json
skill-hub project register --query --request-id project-setup-001 --json

# 批量审计与诊断
skill-hub status --json
skill-hub pull --json
skill-hub dedupe . --canonical .agents/skills --json
skill-hub lint . --paths --project-root "$PWD" --json`,
  service: `# 启动独立 daemon（默认监听 http://127.0.0.1:5525）
skill-hubd

# 在 Linux 注册为当前用户的 systemd 服务
skill-hubd service install --port 5525
skill-hubd service status
skill-hubd service restart

# 检查并升级已安装的 skill-hub 与 skill-hubd
skill-hub upgrade --check
skill-hub upgrade --yes`
};

const header = document.querySelector(".site-header");
const tabs = Array.from(document.querySelectorAll(".code-tab"));
const codeSample = document.querySelector("#code-sample");
const copyButton = document.querySelector(".copy-button");
const copyLabel = copyButton?.querySelector(".copy-label");

function setHeaderState() {
  header?.setAttribute("data-elevated", String(window.scrollY > 12));
}

function setCopyLabel(text) {
  if (copyLabel) {
    copyLabel.textContent = text;
  }
}

function setActiveTab(tab) {
  const key = tab.dataset.code;
  if (!key || !samples[key] || !codeSample) {
    return;
  }

  tabs.forEach((item) => {
    const active = item === tab;
    item.classList.toggle("active", active);
    item.setAttribute("aria-selected", String(active));
  });

  codeSample.textContent = samples[key];
  setCopyLabel("复制");
}

async function copyCode() {
  if (!codeSample || !copyButton) {
    return;
  }

  const text = codeSample.textContent || "";
  try {
    await navigator.clipboard.writeText(text);
    setCopyLabel("已复制");
  } catch {
    setCopyLabel("复制失败");
  }

  window.setTimeout(() => {
    setCopyLabel("复制");
  }, 1600);
}

window.addEventListener("scroll", setHeaderState, { passive: true });
tabs.forEach((tab) => tab.addEventListener("click", () => setActiveTab(tab)));
copyButton?.addEventListener("click", copyCode);
setHeaderState();
