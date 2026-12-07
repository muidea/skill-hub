import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const PLAYWRIGHT_ENTRY =
  process.env.PLAYWRIGHT_PATH ||
  '/home/rangh/.local/share/playwright/node_modules/playwright';

const { chromium } = await import(
  PLAYWRIGHT_ENTRY.endsWith('.js') || PLAYWRIGHT_ENTRY.endsWith('.mjs')
    ? pathToFileURL(PLAYWRIGHT_ENTRY).href
    : pathToFileURL(path.join(PLAYWRIGHT_ENTRY, 'index.mjs')).href
);

function resolveBinary(name) {
  const localBuild = path.join(REPO_ROOT, 'bin', name);
  if (fs.existsSync(localBuild)) return localBuild;
  const userLocal = path.join(os.homedir(), '.local', 'bin', name);
  if (fs.existsSync(userLocal)) return userLocal;
  return name;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeOutput(text, tmpRoot, projectDir) {
  let out = text.replace(/\r\n/g, '\n').trimEnd();
  out = out.replace(new RegExp(escapeRegExp(projectDir), 'g'), '~/my-project');
  out = out.replace(new RegExp(escapeRegExp(tmpRoot), 'g'), '~');
  return out;
}

function runCLI(bin, args, cwd, env) {
  const output = execFileSync(bin, args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return output;
}

function splitChunks(text, chunkSize) {
  const chunks = [];
  for (let i = 0; i < text.length; i += chunkSize) {
    chunks.push(text.slice(0, i + chunkSize));
  }
  return chunks;
}

function renderTerminalHTML() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 920px;
    height: 540px;
    background: #0f172a;
    font-family: 'Ubuntu Sans Mono', 'DejaVu Sans Mono', 'WenQuanYi Zen Hei Mono', 'Noto Color Emoji', monospace;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 18px;
  }
  .window {
    width: 100%;
    height: 100%;
    background: #1e1e2e;
    border: 1px solid #313244;
    border-radius: 12px;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.48);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .titlebar {
    height: 36px;
    background: #181825;
    border-bottom: 1px solid #313244;
    display: flex;
    align-items: center;
    padding: 0 14px;
    position: relative;
    flex-shrink: 0;
  }
  .dots {
    display: flex;
    gap: 8px;
  }
  .dot {
    width: 12px;
    height: 12px;
    border-radius: 50%;
  }
  .dot.red { background: #f38ba8; }
  .dot.yellow { background: #f9e2af; }
  .dot.green { background: #a6e3a1; }
  .title {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    color: #a6adc8;
    font-size: 13px;
    letter-spacing: 0.2px;
  }
  .screen {
    flex: 1;
    padding: 16px 20px;
    color: #cdd6f4;
    font-size: 13.5px;
    line-height: 1.5;
    overflow: hidden;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .block {
    margin-bottom: 10px;
  }
  .prompt-line {
    display: block;
  }
  .prompt-dir {
    color: #89b4fa;
    font-weight: 700;
  }
  .prompt-sym {
    color: #a6e3a1;
    font-weight: 700;
  }
  .cmd-text {
    color: #f5e0dc;
    font-weight: 600;
  }
  .cursor {
    display: inline-block;
    width: 8px;
    height: 15px;
    background: #cdd6f4;
    vertical-align: -2px;
    margin-left: 1px;
  }
  .out {
    color: #bac2de;
    margin-top: 2px;
  }
  .out .ok {
    color: #a6e3a1;
  }
  .out .accent {
    color: #89dceb;
  }
  .out .muted {
    color: #7f849c;
  }
</style>
</head>
<body>
  <div class="window">
    <div class="titlebar">
      <div class="dots">
        <span class="dot red"></span>
        <span class="dot yellow"></span>
        <span class="dot green"></span>
      </div>
      <div class="title">skill-hub — ~/my-project</div>
    </div>
    <div id="screen" class="screen"></div>
  </div>
  <script>
    function esc(s) {
      return s
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }
    function formatOutput(text) {
      return text.split('\\n').map(line => {
        const escaped = esc(line);
        if (line.includes('✅') || line.includes('✓')) {
          return '<span class="ok">' + escaped + '</span>';
        }
        if (line.startsWith('下一步:') || line.startsWith('项目工作区:') || line.startsWith('使用 ') || line.startsWith('技能ID')) {
          return '<span class="accent">' + escaped + '</span>';
        }
        return escaped;
      }).join('\\n');
    }
    window.renderState = function(blocks, showCursor) {
      const screen = document.getElementById('screen');
      let html = '';
      blocks.forEach((b, idx) => {
        const isLast = idx === blocks.length - 1;
        html += '<div class="block">';
        html += '<span class="prompt-line"><span class="prompt-dir">~/my-project</span> <span class="prompt-sym">$</span> <span class="cmd-text">' + esc(b.cmd) + '</span>';
        if (isLast && showCursor && !b.outputShown) {
          html += '<span class="cursor"></span>';
        }
        html += '</span>';
        if (b.outputShown && b.output) {
          html += '<div class="out">' + formatOutput(b.output) + '</div>';
        }
        html += '</div>';
      });
      if (showCursor && blocks.length > 0 && blocks[blocks.length - 1].outputShown) {
        html += '<div class="block"><span class="prompt-line"><span class="prompt-dir">~/my-project</span> <span class="prompt-sym">$</span> <span class="cursor"></span></span></div>';
      }
      screen.innerHTML = html;
      screen.scrollTop = screen.scrollHeight;
    };
  </script>
</body>
</html>`;
}

async function waitForHttpOK(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ok = await new Promise((resolve) => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      });
      req.on('error', () => resolve(false));
      req.setTimeout(1000, () => {
        req.destroy();
        resolve(false);
      });
    });
    if (ok) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
  const skillHubBin = resolveBinary('skill-hub');
  const skillHubdBin = resolveBinary('skill-hubd');

  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-hub-demo-'));
  const tmpHubHome = path.join(tmpRoot, '.skill-hub');
  const workspaceParent = path.join(os.tmpdir(), 'workspace');
  const workspaceParentExisted = fs.existsSync(workspaceParent);
  const projectDir = path.join(workspaceParent, 'my-project');
  if (fs.existsSync(projectDir)) {
    throw new Error(`Clean demo project path already exists: ${projectDir}`);
  }
  const framesDir = path.join(tmpRoot, 'frames');
  fs.mkdirSync(projectDir, { recursive: true });
  fs.mkdirSync(framesDir, { recursive: true });

  const isolatedEnv = {
    ...process.env,
    HOME: tmpRoot,
    SKILL_HUB_HOME: tmpHubHome,
    SKILL_HUB_DISABLE_SERVICE_BRIDGE: '1',
    USER: 'developer',
    GIT_AUTHOR_NAME: 'developer',
    GIT_AUTHOR_EMAIL: 'dev@example.com',
    GIT_COMMITTER_NAME: 'developer',
    GIT_COMMITTER_EMAIL: 'dev@example.com',
  };

  let daemonProc = null;
  let browser = null;

  try {
    // Part A: Capture real Plan A Quick Start CLI outputs
    const steps = [
      {
        cmd: 'skill-hub init',
        args: ['init'],
        chunkSize: 3,
        charDelayCS: 6,
        pauseAfterOutputCS: 160,
      },
      {
        cmd: 'skill-hub create my-first-skill --description "Project coding guidelines"',
        args: ['create', 'my-first-skill', '--description', 'Project coding guidelines'],
        chunkSize: 5,
        charDelayCS: 5,
        pauseAfterOutputCS: 180,
      },
      {
        cmd: 'skill-hub status',
        args: ['status'],
        chunkSize: 3,
        charDelayCS: 6,
        pauseAfterOutputCS: 380,
      },
    ];

    for (const step of steps) {
      const raw = runCLI(skillHubBin, step.args, projectDir, isolatedEnv);
      step.output = normalizeOutput(raw, tmpRoot, projectDir);
      console.log(`=== CAPTURED: ${step.cmd} ===`);
      console.log(step.output);
      console.log('');
    }

    // Part B: Render terminal animation keyframes and assemble GIF
    browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    const termPage = await browser.newPage({
      viewport: { width: 920, height: 540 },
      deviceScaleFactor: 1,
    });
    await termPage.setContent(renderTerminalHTML(), { waitUntil: 'load' });

    const manifest = [];
    let frameIndex = 0;

    async function captureFrame(blocks, showCursor, delayCS) {
      await termPage.evaluate(
        ({ b, c }) => window.renderState(b, c),
        { b: blocks, c: showCursor }
      );
      const fileName = `frame_${String(frameIndex).padStart(3, '0')}.png`;
      await termPage.screenshot({ path: path.join(framesDir, fileName) });
      manifest.push({ file: fileName, delay_cs: delayCS });
      frameIndex++;
    }

    const completedBlocks = [];
    await captureFrame([{ cmd: '', output: '', outputShown: false }], true, 50);

    for (const step of steps) {
      const chunks = splitChunks(step.cmd, step.chunkSize);
      for (const partial of chunks) {
        const blocks = [
          ...completedBlocks,
          { cmd: partial, output: '', outputShown: false },
        ];
        await captureFrame(blocks, true, step.charDelayCS);
      }
      await captureFrame(
        [...completedBlocks, { cmd: step.cmd, output: '', outputShown: false }],
        true,
        25
      );
      completedBlocks.push({
        cmd: step.cmd,
        output: step.output,
        outputShown: true,
      });
      await captureFrame(completedBlocks, true, step.pauseAfterOutputCS);
    }

    if (process.env.DEMO_INSPECT_FINAL_PNG) {
      const lastFile = manifest[manifest.length - 1].file;
      fs.copyFileSync(
        path.join(framesDir, lastFile),
        process.env.DEMO_INSPECT_FINAL_PNG
      );
    }

    await termPage.close();

    const manifestPath = path.join(framesDir, 'manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

    const assetsDir = path.join(REPO_ROOT, 'docs', 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    const gifPath = path.join(assetsDir, 'demo.gif');

    const gifBuildOut = execFileSync(
      'go',
      ['run', path.join('docs', 'demo', 'png2gif.go'), manifestPath, gifPath],
      { cwd: REPO_ROOT, encoding: 'utf8' }
    );
    console.log(gifBuildOut.trim());

    // Part C: Populate isolated workspace and capture skill-hubd Web UI screenshot
    runCLI(
      skillHubBin,
      ['feedback', 'my-first-skill', '--force'],
      projectDir,
      isolatedEnv
    );
    runCLI(
      skillHubBin,
      ['import', path.join(REPO_ROOT, 'examples'), '--archive', '--archive-only', '--force'],
      projectDir,
      isolatedEnv
    );
    runCLI(skillHubBin, ['use', 'golang-best-practices'], projectDir, isolatedEnv);
    runCLI(skillHubBin, ['apply'], projectDir, isolatedEnv);

    const port = 15525;
    daemonProc = spawn(
      skillHubdBin,
      ['--host', '127.0.0.1', '--port', String(port)],
      {
        cwd: projectDir,
        env: isolatedEnv,
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );

    const adminURL = `http://127.0.0.1:${port}/admin.html`;
    await waitForHttpOK(adminURL, 15000);

    const webPage = await browser.newPage({
      viewport: { width: 1280, height: 920 },
      deviceScaleFactor: 1,
    });
    await webPage.goto(adminURL, { waitUntil: 'networkidle' });
    await webPage.waitForFunction(() => {
      const repos = document.querySelector('#repos');
      const projects = document.querySelector('#projects');
      if (!repos || !projects) return false;
      const reposReady =
        !repos.textContent.includes('加载中...') &&
        repos.querySelectorAll('li').length > 0;
      const projectsReady =
        !projects.textContent.includes('加载中...') &&
        projects.querySelectorAll('li').length > 0;
      return reposReady && projectsReady;
    });

    // Expand project status summary so the screenshot shows live skill status badges
    const statusBtn = webPage.locator('#projects button', { hasText: '状态' }).first();
    if ((await statusBtn.count()) > 0) {
      await statusBtn.click();
      await webPage.waitForFunction(() => {
        const statusEl = document.querySelector('[id^="project-status-"]');
        return (
          statusEl &&
          !statusEl.classList.contains('empty') &&
          !statusEl.textContent.includes('加载中...') &&
          statusEl.querySelectorAll('li').length > 0
        );
      });
    }

    const bodyText = await webPage.evaluate(() => document.body.innerText);
    if (bodyText.includes('/home/rangh')) {
      throw new Error('Detected personal home path in Web UI screenshot content');
    }

    const webuiPath = path.join(assetsDir, 'webui.png');
    await webPage.screenshot({ path: webuiPath, fullPage: false });
    await webPage.close();

    const webuiStats = fs.statSync(webuiPath);
    console.log(
      `Generated ${webuiPath}: ${(webuiStats.size / 1024).toFixed(1)} KB`
    );
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    if (daemonProc && !daemonProc.killed) {
      daemonProc.kill('SIGTERM');
    }
    fs.rmSync(projectDir, { recursive: true, force: true });
    if (!workspaceParentExisted) {
      fs.rmSync(workspaceParent, { recursive: true, force: true });
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
