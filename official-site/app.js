const samples = {
  install: `curl -s https://raw.githubusercontent.com/muidea/skill-hub/master/scripts/install-latest.sh | bash

skill-hub --version
skill-hub init`,
  daily: `skill-hub repo add community https://github.com/community/skills.git
skill-hub repo list

skill-hub list
skill-hub search git
skill-hub use git-expert

skill-hub apply --dry-run
skill-hub apply
skill-hub status`,
  service: `skill-hub serve register local --host 127.0.0.1 --port 6600 --secret-key write-secret
skill-hub serve start local
skill-hub serve status

skill-hub push --dry-run --json
skill-hub serve stop local`
};

const header = document.querySelector(".site-header");
const tabs = Array.from(document.querySelectorAll(".code-tab"));
const codeSample = document.querySelector("#code-sample");
const copyButton = document.querySelector(".copy-button");

function setHeaderState() {
  header?.setAttribute("data-elevated", String(window.scrollY > 12));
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
  if (copyButton) {
    copyButton.lastChild.textContent = "复制";
  }
}

async function copyCode() {
  if (!codeSample || !copyButton) {
    return;
  }

  const text = codeSample.textContent || "";
  try {
    await navigator.clipboard.writeText(text);
    copyButton.lastChild.textContent = "已复制";
  } catch {
    copyButton.lastChild.textContent = "复制失败";
  }

  window.setTimeout(() => {
    copyButton.lastChild.textContent = "复制";
  }, 1600);
}

window.addEventListener("scroll", setHeaderState, { passive: true });
tabs.forEach((tab) => tab.addEventListener("click", () => setActiveTab(tab)));
copyButton?.addEventListener("click", copyCode);
setHeaderState();
