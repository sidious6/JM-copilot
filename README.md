<div align="center">

# Prompt Copilot

**Chrome / Edge 侧边栏扩展，为即梦 AI 创作平台生成高质量 Prompt**

[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](#)
[![React](https://img.shields.io/badge/React-61DAFB?logo=react&logoColor=black)](#)
[![Node.js](https://img.shields.io/badge/Node.js-339933?logo=node.js&logoColor=white)](#)
[![SQLite](https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white)](#)
[![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)](#)
[![License](https://img.shields.io/badge/License-MIT-yellow)](#license)

[快速开始](#快速开始) · [产品亮点](#产品亮点) · [核心功能](#核心功能) · [进阶配置](#进阶配置) · [技术栈](#技术栈)

</div>

---

为 [即梦 (Jimeng / Seedance)](https://jimeng.jianying.com) AI 创作平台打造的 Prompt 生成助手。
只需 2 步，无需配置数据库、无需注册账号，开箱即用。

## 产品亮点

| 亮点 | 说明 |
|------|------|
| 零门槛启动 | 一键脚本安装，本地 SQLite 存储，开箱即用 |
| 四模式覆盖 | 文生图 / 图生图 / 文生视频 / 图生视频 |
| 中英双语输出 | 主 Prompt + 负向描述 + 参数建议 |
| 一键填入即梦 | 自动将生成的 Prompt 填入即梦输入框 |

---

## 快速开始

### 环境要求

- Node.js >= 18
- pnpm >= 8

### 安装与启动

```bash
git clone https://github.com/sidious6/JM-copilot.git
cd JM-copilot
bash setup.sh        # 安装依赖 + 构建 + 生成 .env
pnpm dev:api         # 启动后端
```

然后在 Chrome / Edge 中加载 `apps/extension/dist` 目录即可。

### 配置 API Key

两种方式（任选其一）：

1. **在 .env 文件中配置**（推荐）
   ```
   ARK_API_KEY=your-key
   ARK_BASE_URL=https://ark.cn-beijing.volces.com/api/v3
   ARK_MODEL=your-model-endpoint-id
   ```

2. **在扩展设置页配置**（无需编辑文件）
   打开侧边栏 -> 设置 -> API 配置 -> 填入 Key 和 Model ID

> 扩展设置页的配置优先级高于 .env。

---

## 核心功能

- **四模式支持** -- 文生图 / 图生图 / 文生视频 / 图生视频
- **中英双语输出** -- 主 Prompt + 负向描述 + 参数建议
- **视频分镜卡片** -- 景别 / 运镜 / 画面 / 旁白 / 音效 / 时长
- **一键填入即梦** -- 自动将 Prompt 填入即梦输入框
- **页面上下文感知** -- 自动读取即梦页面当前配置
- **多轮对话优化** -- 持续迭代改进 Prompt
- **智能快捷按钮** -- AI 动态推荐优化方向
- **历史 / 收藏 / 预设管理**

---

## 进阶配置

### 云存储模式（可选）

如需跨设备同步数据，可启用 Supabase 云存储：

1. 创建 [Supabase](https://supabase.com) 项目
2. 执行 `SQL/` 目录下的建表脚本
3. 在 `.env` 中填入 Supabase 配置
4. 重启后端

---

## 项目结构

```
aigc-prompt-copilot/
  apps/
    api/            Express 后端（Prompt 构建 + AI 调用 + 数据存储）
    extension/      Chrome/Edge 扩展（Side Panel UI）
  packages/
    shared/         共享类型定义和常量
  data/             本地数据目录（SQLite + 上传资产，自动创建）
```

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端 | React + TypeScript + Tailwind CSS + Vite |
| 后端 | Express + TypeScript |
| 本地存储 | better-sqlite3 (SQLite) |
| 云存储 | Supabase (PostgreSQL + Auth + Storage) |
| AI | OpenAI SDK（兼容火山方舟 / OpenAI / 其他） |

## 开发

```bash
pnpm install
pnpm build:shared
pnpm dev:api            # 启动后端（热重载）
pnpm dev:extension      # 启动扩展（热重载）
```

---

## License

[MIT](LICENSE)
