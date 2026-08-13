<div align="center">

# Prompt Copilot

**Chrome / Edge 侧边栏扩展，为即梦 AI 创作平台生成高质量 Prompt**

[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](#)
[![React](https://img.shields.io/badge/React-61DAFB?logo=react&logoColor=black)](#)
[![Node.js](https://img.shields.io/badge/Node.js-339933?logo=node.js&logoColor=white)](#)
[![SQLite](https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white)](#)
[![License](https://img.shields.io/badge/License-MIT-yellow)](#license)

[快速开始](#快速开始) · [产品亮点](#产品亮点) · [核心功能](#核心功能) · [进阶配置](#进阶配置) · [技术栈](#技术栈)

</div>

---

为 [即梦 (Jimeng / Seedance)](https://jimeng.jianying.com) AI 创作平台打造的 Prompt 生成助手。
装好 Node.js 后即可启动：本地 SQLite 存储，不必注册账号，不必先改 `.env`。

## 产品亮点

| 亮点 | 说明 |
|------|------|
| 零门槛启动 | 跨平台脚本安装，本地 SQLite（sql.js / WASM），无需 C++ 编译器 |
| 四模式覆盖 | 文生图 / 图生图 / 文生视频 / 图生视频 |
| 中英双语输出 | 主 Prompt + 负向描述 + 参数建议 |
| 一键填入即梦 | 自动将生成的 Prompt 填入即梦输入框 |
| 自带模型或本地模型 | 侧边栏填写 Key，或使用 [Ollama](https://ollama.com/) 零 API 账单 |

---

## 快速开始

全新电脑上：装好 Node.js 后，用仓库里的脚本检查环境、安装依赖、构建扩展并启动 API。不必先改 `.env`。

### 环境要求

| 必须 | 可选 |
|------|------|
| [Node.js](https://nodejs.org/) **18 ~ 22**（推荐 **20 LTS**） | [Git](https://git-scm.com/)（用 zip 下载源码则可省略） |
| npm（随 Node 一起安装） | [Ollama](https://ollama.com/)（想零 API 账单时再装） |
| Chrome 或 Edge | pnpm（脚本会自动启用） |

还需要 **一个** 大模型来源（扩展加载后再配即可）：火山方舟 / OpenAI 兼容 API Key，或本机 Ollama。

### 一键检查并启动（推荐）

**Windows（命令提示符、PowerShell，或资源管理器里双击 `setup.cmd`）**

```bat
git clone https://github.com/sidious6/JM-copilot.git
cd JM-copilot
setup.cmd
```

**macOS / Linux**

```bash
git clone https://github.com/sidious6/JM-copilot.git
cd JM-copilot
chmod +x setup.sh
./setup.sh
```

任意系统也可以：

```bash
node scripts/setup.mjs --check     # 只检查，不启动
node scripts/setup.mjs --install   # 检查 + 安装 + 构建扩展
node scripts/setup.mjs             # 检查 + 安装 + 构建 + 启动 API
```

### 加载扩展

1. 保持 API 运行（默认 [http://localhost:3000](http://localhost:3000)）
2. Chrome 打开 `chrome://extensions`（Edge 为 `edge://extensions`）
3. 打开「开发者模式」→「加载已解压的扩展程序」
4. 选择仓库里的 `apps/extension/dist`
5. 打开 [jimeng.jianying.com](https://jimeng.jianying.com)，点击扩展图标打开侧边栏

### 配置模型

在侧边栏 **设置 → API 配置**（推荐，不必编辑 `.env`）：

- **火山方舟 / OpenAI 兼容**：填 API Key、Base URL、Model ID，点保存
- **Ollama**：点「Ollama 预设」，把 Model 改成你已 `ollama pull` 的名字（如 `llama3.1`），点保存

> 不要把真实 Key 写进 `VITE_ARK_*`。Vite 会把这些变量打进扩展包。

### 各系统安装 Node.js

<details>
<summary>Windows</summary>

1. 打开 [https://nodejs.org/](https://nodejs.org/)，下载 **20 LTS** 的 Windows Installer（`.msi`）。
2. 安装时勾选 **Add to PATH**。
3. **关掉并重新打开** 终端，执行 `node -v`，应显示 `v20.x`。

</details>

<details>
<summary>macOS</summary>

```bash
brew install node@20
# 或
nvm install 20 && nvm use 20
```

</details>

<details>
<summary>Linux</summary>

推荐用 [nvm](https://github.com/nvm-sh/nvm) 安装 Node 20，或从 [nodejs.org](https://nodejs.org/) 下载对应发行版。

</details>

---

## 核心功能

- **四模式支持** — 文生图 / 图生图 / 文生视频 / 图生视频
- **中英双语输出** — 主 Prompt + 负向描述 + 参数建议
- **视频分镜卡片** — 景别 / 运镜 / 画面 / 旁白 / 音效 / 时长
- **一键填入即梦** — 自动将 Prompt 填入即梦输入框
- **页面上下文感知** — 自动读取即梦页面当前配置
- **多轮对话优化** — 持续迭代改进 Prompt
- **智能快捷按钮** — AI 动态推荐优化方向
- **历史 / 收藏 / 预设管理**

---

## 进阶配置

### 服务端 `.env`（可选）

若希望 Key 只放在本机后端、不写进扩展存储，可在根目录 `.env` 填写：

```
ARK_API_KEY=
ARK_BASE_URL=https://ark.cn-beijing.volces.com/api/v3
ARK_MODEL=
```

扩展设置页的配置优先级高于 `.env`。

### 云存储模式（可选）

如需跨设备同步数据，可启用 [Supabase](https://supabase.com)：

1. 创建 Supabase 项目
2. 执行 `SQL/` 目录下的建表脚本
3. 在 `.env` 中填入 `SUPABASE_URL` / `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_KEY`
4. 重启后端，并在扩展设置中切换到云存储模式

---

## 项目结构

```
JM-copilot/
  apps/
    api/            Express 后端（Prompt 构建 + AI 调用 + 数据存储）
    extension/      Chrome/Edge 扩展（Side Panel UI）
  packages/
    shared/         共享类型定义和常量
  data/             本地数据目录（SQLite + 上传资产，自动创建，不入库）
```

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | React + TypeScript + Tailwind CSS + Vite |
| 后端 | Express + TypeScript |
| 本地存储 | sql.js（SQLite WASM，零原生编译） |
| 云存储 | Supabase（可选，PostgreSQL + Auth + Storage） |
| AI | OpenAI SDK（兼容火山方舟 / OpenAI / Ollama / 其他） |

## 开发

```bash
pnpm install
pnpm build:shared
pnpm dev:api            # 启动后端（热重载）
pnpm dev:extension      # 启动扩展（热重载；改完需重新加载 unpacked 扩展）
```

日常改代码后重新构建扩展：

```bash
pnpm build:extension
```

然后在 `chrome://extensions` 里点该扩展的刷新。

---

## License

[MIT](LICENSE)
