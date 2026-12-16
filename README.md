# 星尘成树 · Stardust Noel

> 只属于你的圣诞 —— 一个以圣诞树、星尘与照片回忆为主题的互动网页。

**当前状态（2026-12）**：这是一个纯静态前端。照片、每张照片的文字和祝福只保存在当前浏览器的 IndexedDB 中；项目尚未接入后端、数据库、登录或云端存储，因此不会跨设备同步。后续计划是在不改变现有视觉与交互的前提下接入云端数据持久化。

## 功能

- **圣诞树与星尘**：Canvas 2D + WebGL 渲染，支持拖动旋转圣诞树、散开星尘、聚成圣诞树、点亮心愿。
- **照片与回忆**：最多添加 8 张照片；浏览器本地压缩后写入相册。支持查看大图、切换上一张/下一张、滑动切换、为每张照片写一句话。
- **祝福文字**：点亮心愿时显示自定义祝福；修改后保存。
- **手势互动**：开启摄像头后，通过 MediaPipe Hand Landmarker 在浏览器本地识别张开手掌、握拳、食指指向、拇指与食指捏合、双手比心等手势。摄像头画面不上传服务器。
- **音乐**：播放/暂停内置配乐。
- **交互说明**：内置“玩法说明”弹窗；支持触屏、鼠标和键盘操作。
- **示例插画**：没有用户照片时，用 Canvas 现场生成 3 张示例插画；它们不会写入存储。

## 技术栈

| 类别 | 说明 |
| --- | --- |
| 页面 | 单张静态 HTML（`dist/index.html`），使用原生 `<dialog>`、`<audio>`、`<canvas>` |
| 样式 | 手写 CSS（`dist/style.css`），无 CSS 框架或预处理器 |
| 脚本 | 原生 JavaScript，无框架；多个脚本通过 `<script>` 顺序加载，手势模块使用动态 `import()` |
| 渲染 | Canvas 2D + WebGL（缺少 WebGL 时自动降级为 Canvas 2D） |
| 照片处理 | 浏览器内 Canvas 压缩，输出最长边 1440px、质量 0.87 的 JPEG |
| 本地存储 | IndexedDB（数据库 `noel-stardust`、对象仓库 `album`、键 `current`） |
| 手势识别 | MediaPipe Tasks Vision 0.10.21（`HandLandmarker`，本地 WASM + 模型，CPU 推理） |
| 音乐/字体 | HTML5 `<audio>` 加载本地 MP3；本地字体 `great-vibes.ttf` |
| 构建与依赖 | **无构建步骤**：没有 `package.json`、没有安装依赖、没有打包命令；网站资源全部随仓库提供，不依赖外部 CDN |

## 本地运行

项目不需要安装依赖，也不需要构建。用任意静态 HTTP 服务器托管 `dist/` 目录即可。

### 方式一：Node.js

在仓库根目录执行：

```bash
npx --yes serve dist -l 8000
```

然后打开 <http://localhost:8000>。

### 方式二：Python 3

如果本机已安装 Python 3，可在仓库根目录执行：

```bash
python -m http.server 8000 --directory dist
```

然后打开 <http://localhost:8000>。

### 方式三：编辑器

在 VS Code 中安装 Live Server 插件，打开 `dist/index.html` 后使用“Open with Live Server”。任何其他静态文件服务器也可以。

> **请通过 `http://localhost` 或 HTTPS 访问页面。** 直接双击 `dist/index.html`（`file://`）会限制摄像头和模块加载，手势识别无法使用。建议使用最新版本的 Chrome、Edge、Safari 或 Firefox。

## 项目结构

```text
.
├── dist/                         可直接部署的静态站点
│   ├── index.html                页面入口
│   ├── style.css                 页面样式
│   ├── main.js                   照片、相册、祝福与手势调度
│   ├── scene.js                  圣诞树场景与交互
│   ├── fir.js                    程序化松针
│   ├── ornaments.js              装饰贴图
│   ├── night.js                  夜空背景
│   ├── postcards.js              示例插画绘制
│   ├── hands.js                  摄像头与手势识别
│   ├── music.js                  音乐控制
│   ├── great-vibes.ttf           字体
│   ├── noel-48.mp3               内置配乐
│   ├── font-license.txt          字体许可
│   └── vision/                   MediaPipe 视觉识别资源、模型及许可文件
├── .openai/
│   └── hosting.json              静态托管目录声明（OpenAI Sites 使用；不影响本地运行）
├── .gitignore
└── README.md
```

`index.html` 中的脚本加载顺序为：`night.js` → `postcards.js` → `music.js` → `hands.js` → `ornaments.js` → `fir.js` → `scene.js` → `main.js`。

`vision/` 目录中包含 MediaPipe 运行时、两个 WASM 版本和手部模型（约 27 MB）。手势模块只有在用户点击“开启手势”后才会加载这些资源。

## 数据与隐私

- 照片以 `data:image/jpeg;base64,...` 形式存储在 IndexedDB 的 `noel-stardust` 数据库中；每张照片的文字和整体祝福保存在同一个记录里。
- 最多保存 8 张照片。项目没有使用 localStorage 或 sessionStorage。
- 数据按“浏览器 + 网址（源）”隔离：刷新或重新打开页面可以恢复；换设备、换浏览器或换网址后不会出现；清除站点数据或浏览器数据会删除这些照片和文字。
- 照片、文字和摄像头画面不会上传到本项目的服务器（当前也没有服务器）。手势识别在浏览器本地完成。
- 首次添加照片后，示例插画会被替换；把用户照片全部删除后，示例插画会重新出现。

## 部署（静态托管）

- **部署目录**：`dist/`
- **构建命令**：无（留空或选择“无构建”）
- **输出目录**：`dist`
- **环境变量**：当前不需要

可作为纯静态站点部署到 EdgeOne Pages（现称 EdgeOne Makers）等平台：导入本 Git 仓库后，无需安装依赖或执行构建，直接发布 `dist/` 目录即可。

> 部署前请注意（截至 2026-12，具体以官方文档和控制台为准）：若平台加速区域包含中国大陆，项目域名/部署域名通常只能通过带有有效期的预览链接访问；要长期稳定地服务中国大陆用户，一般需要绑定已完成工信部 ICP 备案的自定义域名。平台规则可能调整，部署时请再次核对。

`.openai/hosting.json` 只是静态目录声明（`static.directory = "dist"`），不参与页面运行，也不是 EdgeOne 的配置文件。

## 第三方资源与许可

- `dist/great-vibes.ttf`：Great Vibes 字体，SIL Open Font License 1.1；许可全文见 [`dist/font-license.txt`](dist/font-license.txt)。
- `dist/vision/`：MediaPipe Tasks Vision 0.10.21 与 Hand Landmarker 模型，Apache License 2.0；版权与来源见 [`dist/vision/NOTICE.txt`](dist/vision/NOTICE.txt)，许可全文见 [`dist/vision/LICENSE.txt`](dist/vision/LICENSE.txt)。
- `dist/noel-48.mp3`：内置配乐文件，按仓库现状保留；仓库内未附该音频的单独授权说明，公开部署或再分发前建议确认其使用许可。
- 上述许可与声明文件应随源码一起保留，不要删除。

本仓库目前没有项目级 `LICENSE` 文件；项目代码的授权方式尚未声明。

## 已知限制与后续计划

- 当前没有后端、数据库、云端照片存储、账号系统或管理权限；无法实现跨设备同步。
- 照片只保存在浏览器本地，最多 8 张；没有服务端校验、上传进度、失败重试或资源滥用防护。
- 仓库目前不包含自动化测试脚本。
- 后续计划：在不改变原有视觉设计、动画和交互的前提下，接入云端后端与存储，并完成权限、安全和多设备同步改造。

## 开发约定

- 直接修改 `dist/` 中的源码；本项目没有构建步骤。
- `dist/` 是部署目录，必须继续被 Git 跟踪，不要将其加入 `.gitignore`。
- 不要提交 `node_modules`、环境变量文件、密钥、本地日志或临时文件。相关规则已写入 `.gitignore`。
- 第三方资源升级时，请同步更新本文件中的版本与许可说明。
