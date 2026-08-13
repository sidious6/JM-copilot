#!/usr/bin/env node
/**
 * Cross-platform env check + install + start API.
 *
 *   node scripts/setup.mjs           check, install if needed, build extension, start API
 *   node scripts/setup.mjs --check   check only
 *   node scripts/setup.mjs --install check + install + build, do not start
 *
 * Windows / macOS / Linux share this script.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const MIN_NODE = 18;
const MAX_NODE = 22;
const API_PORT = 3000;
const PNPM_SPEC = 'pnpm@9.15.9';

const args = new Set(process.argv.slice(2));
const CHECK_ONLY = args.has('--check');
const INSTALL_ONLY = args.has('--install');

const isWin = process.platform === 'win32';
const isMac = process.platform === 'darwin';
const isLinux = process.platform === 'linux';

const color = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
  bold: '\x1b[1m',
};

function osLabel() {
  if (isWin) return `Windows ${os.release()}`;
  if (isMac) return `macOS ${os.release()}`;
  if (isLinux) return `Linux ${os.release()}`;
  return `${process.platform} ${os.release()}`;
}

function ok(msg) {
  console.log(`  ${color.green}OK${color.reset}    ${msg}`);
}
function warn(msg) {
  console.log(`  ${color.yellow}WARN${color.reset}  ${msg}`);
}
function fail(msg) {
  console.log(`  ${color.red}FAIL${color.reset}  ${msg}`);
}
function info(msg) {
  console.log(`  ${color.dim}--${color.reset}    ${msg}`);
}
function heading(title) {
  console.log(`\n${color.bold}${title}${color.reset}`);
}

function nodeMajor() {
  const m = /^v(\d+)/.exec(process.version);
  return m ? Number(m[1]) : 0;
}

function run(command, commandArgs, options = {}) {
  return spawnSync(command, commandArgs, {
    cwd: ROOT,
    encoding: 'utf8',
    shell: isWin,
    ...options,
  });
}

function which(bin) {
  const probe = isWin ? 'where' : 'which';
  const result = run(probe, [bin], { stdio: 'pipe' });
  return result.status === 0;
}

function portFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.on('error', () => resolve(false));
    server.listen({ port, host: '127.0.0.1' }, () => {
      server.close(() => resolve(true));
    });
  });
}

function ensureEnv() {
  const envPath = path.join(ROOT, '.env');
  const examplePath = path.join(ROOT, '.env.example');
  if (fs.existsSync(envPath)) {
    ok('.env 已存在');
    return true;
  }
  if (!fs.existsSync(examplePath)) {
    fail('缺少 .env.example，无法自动创建 .env');
    return false;
  }
  fs.copyFileSync(examplePath, envPath);
  ok('已从 .env.example 创建 .env（全部可选，不必立刻填写）');
  return true;
}

function ensureDataDir() {
  const dataDir = path.join(ROOT, 'data');
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.accessSync(dataDir, fs.constants.W_OK);
    ok(`数据目录可写: ${dataDir}`);
    return true;
  } catch (err) {
    fail(`无法创建或写入 data/ 目录: ${err.message}`);
    return false;
  }
}

function nodeInstallHint() {
  if (isWin) {
    return '从 https://nodejs.org/ 安装 20 LTS，安装时勾选 “Add to PATH”，然后重新打开终端。';
  }
  if (isMac) {
    return '推荐: brew install node@20   或   nvm install 20 && nvm use';
  }
  return '推荐: 使用 nvm 安装 Node 20，或从 https://nodejs.org/ 下载对应发行版。';
}

/** @returns {string[]} command + args prefix to invoke pnpm */
function resolvePnpm() {
  if (which('pnpm')) return ['pnpm'];
  info('未检测到 pnpm，尝试通过 corepack 启用...');
  run('corepack', ['enable'], { stdio: 'pipe' });
  run('corepack', ['prepare', PNPM_SPEC, '--activate'], { stdio: 'pipe' });
  if (which('pnpm')) return ['pnpm'];
  info(`改用 npx ${PNPM_SPEC}`);
  return ['npx', '--yes', PNPM_SPEC];
}

function runPnpm(pnpm, pnpmArgs, inherit = true) {
  const [cmd, ...prefix] = pnpm;
  return spawnSync(cmd, [...prefix, ...pnpmArgs], {
    cwd: ROOT,
    encoding: 'utf8',
    shell: isWin,
    stdio: inherit ? 'inherit' : 'pipe',
  });
}

async function checkEnvironment() {
  let failed = 0;
  let warnings = 0;

  heading('1. 系统');
  ok(`操作系统: ${osLabel()}`);
  info(`架构: ${os.arch()}    Shell: ${process.env.ComSpec || process.env.SHELL || 'unknown'}`);

  heading('2. Node.js / npm');
  const major = nodeMajor();
  if (major < MIN_NODE || major > MAX_NODE) {
    fail(`当前 Node ${process.version}，需要 ${MIN_NODE} ~ ${MAX_NODE}（推荐 20 LTS）`);
    info(nodeInstallHint());
    failed += 1;
  } else {
    ok(`Node ${process.version}`);
  }

  const npmResult = run('npm', ['-v'], { stdio: 'pipe' });
  if (npmResult.status !== 0) {
    fail('找不到 npm。Node 安装不完整，请重装 Node.js 并勾选 npm。');
    failed += 1;
  } else {
    ok(`npm ${String(npmResult.stdout || '').trim()}`);
  }

  if (which('pnpm')) {
    const pnpm = run('pnpm', ['-v'], { stdio: 'pipe' });
    ok(`pnpm ${String(pnpm.stdout || '').trim()}`);
  } else {
    info('未检测到 pnpm。安装依赖时会自动通过 corepack / npx 使用 pnpm 9。');
  }

  if (which('git')) {
    const git = run('git', ['--version'], { stdio: 'pipe' });
    ok(String(git.stdout || 'git').trim());
  } else {
    warn('未检测到 git。从 GitHub 克隆仓库需要 git；若你已用 zip 解压则可以忽略。');
    warnings += 1;
    if (isWin) info('Windows 安装: https://git-scm.com/download/win');
    if (isMac) info('macOS 安装: xcode-select --install  或  brew install git');
  }

  heading('3. 项目文件');
  if (!fs.existsSync(path.join(ROOT, 'package.json'))) {
    fail('未找到 package.json，请在仓库根目录运行本脚本。');
    failed += 1;
  } else {
    ok('仓库根目录正确');
  }
  if (!ensureEnv()) failed += 1;
  if (!ensureDataDir()) failed += 1;

  heading('4. 端口');
  const apiFree = await portFree(API_PORT);
  if (apiFree) {
    ok(`API 端口 ${API_PORT} 空闲`);
  } else {
    warn(`API 端口 ${API_PORT} 已被占用。请先关掉占用该端口的程序，或在 .env 里改 PORT。`);
    warnings += 1;
    if (isWin) info(`查看占用: netstat -ano | findstr :${API_PORT}`);
    else info(`查看占用: lsof -i :${API_PORT}`);
  }

  heading('5. 可选：本地模型 Ollama');
  const ollama = run('ollama', ['--version'], { stdio: 'pipe' });
  if (ollama.status === 0) {
    ok(`已安装 Ollama ${String(ollama.stdout || ollama.stderr || '').trim() || ''}`.trim());
    info('在扩展「设置 → API 配置」中点 Ollama 预设，填写已 pull 的模型名即可零 API 账单使用。');
  } else {
    info('未安装 Ollama（可选）。也可以在设置页粘贴火山方舟 / OpenAI 兼容 API Key。');
    if (isWin) info('下载: https://ollama.com/download/windows');
    if (isMac) info('下载: https://ollama.com/download/mac  或  brew install ollama');
    if (isLinux) info('安装: curl -fsSL https://ollama.com/install.sh | sh');
  }

  return { failed, warnings };
}

function needsInstall() {
  return !fs.existsSync(path.join(ROOT, 'node_modules'));
}

function installDeps(pnpm) {
  heading('6. 安装依赖');
  info('本地数据库使用 sql.js（WASM），不需要 Python 或 C++ 编译器。首次安装可能需要 1～3 分钟。');
  const result = runPnpm(pnpm, ['install']);
  if (result.status !== 0) {
    fail('pnpm install 失败。请确认 Node 版本为 18～22，删除 node_modules 后重试。');
    return false;
  }
  ok('依赖安装完成');
  return true;
}

function buildExtension(pnpm) {
  heading('7. 构建扩展');
  info('Chrome / Edge 加载的是 apps/extension/dist，需要先编译。');
  const shared = runPnpm(pnpm, ['build:shared']);
  if (shared.status !== 0) {
    fail('shared 包构建失败。');
    return false;
  }
  const ext = runPnpm(pnpm, ['build:extension']);
  if (ext.status !== 0) {
    fail('扩展构建失败。');
    return false;
  }
  ok('扩展已构建: apps/extension/dist');
  return true;
}

function printNextSteps() {
  heading('接下来');
  const distPath = path.join(ROOT, 'apps', 'extension', 'dist');
  console.log(`
  1. 保持本窗口运行（API: ${color.cyan}http://localhost:${API_PORT}${color.reset}）
  2. Chrome / Edge 打开  ${color.cyan}chrome://extensions${color.reset}  （Edge 为 ${color.cyan}edge://extensions${color.reset}）
  3. 打开「开发者模式」→「加载已解压的扩展程序」
  4. 选择目录:  ${color.cyan}${distPath}${color.reset}
  5. 打开 https://jimeng.jianying.com ，点扩展图标打开侧边栏
  6. 打开「设置 → API 配置」
       · 粘贴火山方舟 / OpenAI 兼容 Key 与 Model ID，或
       · 点 Ollama 预设，填写本机已 pull 的模型名（如 llama3.1）
`);
}

function startApi(pnpm) {
  heading('8. 启动 API');
  printNextSteps();
  info('按 Ctrl+C 停止。');
  console.log('');

  const [cmd, ...prefix] = pnpm;
  const child = spawn(cmd, [...prefix, 'dev:api'], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: isWin,
    env: process.env,
  });

  child.on('exit', (code) => {
    process.exit(code ?? 0);
  });
}

async function main() {
  console.log(`\n${color.bold}Prompt Copilot 环境检查${color.reset}  (${osLabel()})\n`);

  const { failed, warnings } = await checkEnvironment();

  if (failed > 0) {
    console.log(`\n${color.red}检查未通过（${failed} 项失败${warnings ? `，${warnings} 项警告` : ''}）。按上面的提示修好后再运行本脚本。${color.reset}\n`);
    process.exit(1);
  }

  if (warnings > 0) {
    console.log(`\n${color.yellow}检查通过，但有 ${warnings} 项警告。通常仍可启动。${color.reset}`);
  } else {
    console.log(`\n${color.green}环境检查通过。${color.reset}`);
  }

  if (CHECK_ONLY) {
    process.exit(0);
  }

  const pnpm = resolvePnpm();

  if (needsInstall() || INSTALL_ONLY) {
    if (!installDeps(pnpm)) process.exit(1);
  } else {
    heading('6. 依赖');
    ok('node_modules 已存在，跳过 pnpm install（如要重装请删除 node_modules 后再运行）');
  }

  const distMarker = path.join(ROOT, 'apps', 'extension', 'dist', 'manifest.json');
  if (!fs.existsSync(distMarker) || INSTALL_ONLY) {
    if (!buildExtension(pnpm)) process.exit(1);
  } else {
    heading('7. 扩展');
    ok('apps/extension/dist 已存在，跳过构建（改前端后请运行 pnpm build:extension）');
  }

  if (INSTALL_ONLY) {
    printNextSteps();
    console.log(`  然后运行:  ${color.cyan}pnpm dev:api${color.reset}\n`);
    process.exit(0);
  }

  startApi(pnpm);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
