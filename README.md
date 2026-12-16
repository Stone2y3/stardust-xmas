# 星尘成树 · Stardust Noel

> 只属于你的圣诞 —— 一个以圣诞树、星尘与照片回忆为主题的互动网页。

**当前状态（2026-12）**：前端目前仍是**浏览器本地版**：照片、每张照片的文字和祝福只保存在当前浏览器的 IndexedDB 中，不会自动上传或跨设备同步。仓库中已准备云端后端代码（EdgeOne Makers Cloud Functions + PostgreSQL + Blob）和数据库迁移，但**尚未在 EdgeOne 上部署、绑定数据库，也尚未把前端切换到云端 API**。

## 当前可用功能（浏览器本地版）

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
| 前端页面 | 单张静态 HTML（`dist/index.html`），使用原生 `<dialog>`、`<audio>`、`<canvas>`；手写 CSS；原生 JavaScript，无前端框架 |
| 前端渲染 | Canvas 2D + WebGL（缺少 WebGL 时自动降级为 Canvas 2D） |
| 前端照片处理 | 浏览器内 Canvas 压缩，输出最长边 1440px、质量 0.87 的 JPEG |
| 前端本地存储（当前） | IndexedDB（数据库 `noel-stardust`、对象仓库 `album`、键 `current`） |
| 手势识别 | MediaPipe Tasks Vision 0.10.21（`HandLandmarker`，本地 WASM + 模型，CPU 推理） |
| 云端后端（代码已准备） | EdgeOne Makers Cloud Functions（Node.js，入口 `cloud-functions/api/[[default]].js`） |
| 云端数据库 | EdgeOne Makers PostgreSQL，通过 `@edgeone/makers-pg` 访问；迁移位于 `db/migrations/` |
| 云端照片存储 | EdgeOne Makers Blob，通过 `@edgeone/pages-blob` 访问；照片文件不放入数据库 |
| 管理权限 | 管理员口令登录，成功后获得 HttpOnly 会话 Cookie；访客只读，管理操作仅管理员可执行 |
| 构建与依赖 | 静态前端本身不需要编译；根目录 `package.json` 用于后端依赖安装、检查和测试。`npm run build` 只验证 `dist/` 完整性 |
| 音乐/字体 | HTML5 `<audio>` 加载本地 MP3；本地字体 `great-vibes.ttf` |

## 本地运行

### 静态前端

静态前端不需要安装依赖，也不需要构建。用任意静态 HTTP 服务器托管 `dist/` 目录即可。

在仓库根目录执行：

```bash
npx --yes serve dist -l 8000
```

或者（本机已安装 Python 3 时）：

```bash
python -m http.server 8000 --directory dist
```

然后打开 <http://localhost:8000>。

也可以在 VS Code 中安装 Live Server 插件，打开 `dist/index.html` 后使用“Open with Live Server”。

> **请通过 `http://localhost` 或 HTTPS 访问页面。** 直接双击 `dist/index.html`（`file://`）会限制摄像头和模块加载，手势识别无法使用。建议使用最新版本的 Chrome、Edge、Safari 或 Firefox。

### 后端依赖、检查与测试

当前后端代码不能脱离 EdgeOne 的 PostgreSQL / Blob / 环境变量在本地完整运行；不过语法、构建和核心逻辑测试可以本地执行：

```bash
npm ci
npm test
npm run build
```

- `npm test` 使用 Node 内置测试运行器，覆盖验证规则、会话 Cookie、管理员登录、照片 API 的增删改查、JPEG 校验、照片数量上限等（使用内存数据库和 Blob 替身）。
- `npm run build` 检查 `dist/` 和云端后端必要文件是否存在。
- `npm run secret` 会生成一个随机的会话签名密钥，可用于配置 `ALBUM_SESSION_SECRET`。

要测试真实云端 API，需要先在 EdgeOne Makers 中创建项目、绑定 PostgreSQL 并配置环境变量，见下文“部署”。

## 项目结构

```text
.
├── dist/                         可直接部署的静态前端
│   ├── index.html                页面入口
│   ├── style.css                 页面样式
│   ├── main.js                   照片、相册、祝福与手势调度（当前仍使用 IndexedDB）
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
├── cloud-functions/
│   └── api/[[default]].js        云端相册 API（/api/*，待部署）
├── db/
│   └── migrations/
│       └── 0001_album.sql        PostgreSQL 表结构、RLS 与触发器（待部署）
├── tests/                        Node.js 单元/接口测试
├── scripts/                      dist 检查脚本、会话密钥生成脚本
├── edgeone.json                  EdgeOne Makers 部署与迁移配置
├── package.json / package-lock.json
├── .env.example                  环境变量示例（不含真实值）
├── .openai/hosting.json          原有静态托管目录声明；不影响当前运行
├── .gitignore
└── README.md
```

`index.html` 中的前端脚本加载顺序为：`night.js` → `postcards.js` → `music.js` → `hands.js` → `ornaments.js` → `fir.js` → `scene.js` → `main.js`。

`vision/` 目录中包含 MediaPipe 运行时、两个 WASM 版本和手部模型（约 27 MB）。手势模块只有在用户点击“开启手势”后才会加载这些资源。

## 数据与隐私

### 当前浏览器本地版（前端仍在使用）

- 照片以 `data:image/jpeg;base64,...` 形式存储在 IndexedDB 的 `noel-stardust` 数据库中；每张照片的文字和整体祝福保存在同一个记录里。
- 最多保存 8 张照片。项目没有使用 localStorage 或 sessionStorage。
- 数据按“浏览器 + 网址（源）”隔离：刷新或重新打开页面可以恢复；换设备、换浏览器或换网址后不会出现；清除站点数据或浏览器数据会删除这些照片和文字。
- 照片、文字和摄像头画面不会上传到本项目的服务器（当前前端也没有调用云端 API）。手势识别在浏览器本地完成。
- 首次添加照片后，示例插画会被替换；把用户照片全部删除后，示例插画会重新出现。

### 云端后端的数据模型（代码已准备，待部署和接入）

- **PostgreSQL 表 `album_photos`**：照片 ID（UUID）、Blob 对象键、照片文字、内容类型、字节数、上传时间；对象键是服务端生成的随机路径，不包含用户输入。
- **PostgreSQL 表 `album_settings`**：全局祝福文字。
- **Blob**：JPEG 文件本体，存放在 `photos/<随机 UUID>.jpg`。Blob 命名空间默认为 `stardust-album`，可通过 `ALBUM_BLOB_STORE` 修改。
- **照片数量上限 8 张**：数据库触发器使用事务级锁防止并发上传绕过上限；API 层也会提前检查。
- **照片限制**：仅接受 JPEG（检查 MIME 与文件头）；单张不超过 4 MiB；最多 8 张；照片文字最多 66 个字符；祝福最多 90 个字符。
- **权限模型**：相册公开可读；上传、删除、修改照片文字和祝福必须通过管理员登录。浏览器端不会拿到数据库或 Blob 的长期密钥。
- **管理员登录**：`POST /api/admin/login` 成功后下发 HttpOnly、SameSite=Lax 的签名会话 Cookie（HTTPS 下带 Secure）；7 天过期。管理员口令只通过服务端环境变量配置。
- **幂等上传**：`POST /api/photos` 可附带可选字段 `id`（UUID）；客户端重试时复用同一个 `id` 会返回已有照片，不会重复创建记录。
- **失败处理**：照片先写入 Blob，再写数据库；数据库明确拒绝时会清理未使用的 Blob。删除时先删除 Blob，再删除数据库记录，失败会返回错误并保留可重试路径。
- **数据库访问隔离**：两张表启用 RLS 且不创建客户端策略；浏览器不直接连接 PostgreSQL。当前 Functions 使用绑定时注入的 secret key。

## 云端 API（代码已准备，待部署）

所有接口位于同一站点的 `/api` 下，返回 JSON（图片接口除外）。

| 方法与路径 | 权限 | 作用 |
| --- | --- | --- |
| `GET /api/health` | 公开 | 存活检查 |
| `GET /api/photos` | 公开 | 获取照片列表、祝福、上限及当前管理员状态；照片项包含 `id`、`caption`、`src`（指向图片接口）、`createdAt` 等 |
| `POST /api/photos` | 管理员 | 以 `multipart/form-data` 上传：`photo`（JPEG）、`caption`、可选 `id` |
| `PUT /api/photos/:id` | 管理员 | 修改照片文字（JSON：`{ "caption": "..." }`） |
| `DELETE /api/photos/:id` | 管理员 | 删除 Blob 文件与数据库记录 |
| `GET /api/photos/:id/image` | 公开 | 通过 Functions 读取私有 Blob 并返回 JPEG |
| `PUT /api/settings` | 管理员 | 修改全局祝福（JSON：`{ "greeting": "..." }`） |
| `POST /api/admin/login` | 公开 | 管理员口令登录，写入会话 Cookie |
| `POST /api/admin/logout` | 公开 | 清除会话 Cookie |
| `GET /api/admin/session` | 公开 | 查询当前是否已登录 |

写操作的请求若带有 `Origin`，还会校验其主机与站点一致。管理员登录失败会按 IP 做进程中限流（每个 Functions 实例独立；重启或横向扩容会重置计数）。

## 环境变量

真实值只配置在 EdgeOne 项目设置中，不要提交到 Git。`.env.example` 提供了变量名示例。

| 变量 | 是否必需 | 说明 |
| --- | --- | --- |
| `MY_PG_URL` | 绑定 PostgreSQL 后自动注入 | PostgreSQL Data API 地址，不要手动改动 |
| `MY_PG_SECRET_KEY` | 绑定 PostgreSQL 后自动注入 | 服务端私钥，绝不可暴露到前端 |
| `ALBUM_ADMIN_PASSWORD` | 必需 | 管理员口令，至少 8 个字符；建议使用长口令 |
| `ALBUM_SESSION_SECRET` | 必需 | 会话签名密钥，至少 32 个字符；可用 `npm run secret` 生成 |
| `ALBUM_BLOB_STORE` | 可选 | Blob 命名空间，默认 `stardust-album` |

## 部署（EdgeOne Makers）

部署配置文件为 `edgeone.json`：

- 安装命令：`npm ci`
- 构建命令：`npm run build`
- 输出目录：`dist`
- Node.js 构建版本：`22.21.1`
- 数据库迁移目录：`db/migrations`

部署步骤：

1. 在 EdgeOne Makers 控制台创建/登录项目，导入本 GitHub 仓库（导入私有仓库时需要授权 EdgeOne 访问该仓库）。
2. 在项目中创建并绑定 PostgreSQL 数据库；平台会自动注入 `MY_PG_URL` 与 `MY_PG_SECRET_KEY`，部署时自动执行 `db/migrations/0001_album.sql`。
3. 在项目环境变量中配置 `ALBUM_ADMIN_PASSWORD` 和 `ALBUM_SESSION_SECRET`（可先运行 `npm run secret` 生成密钥）。
4. 部署后，Blob 命名空间（默认 `stardust-album`）会在第一次调用 `getStore()` 时自动创建。
5. 访问 `/api/health` 和 `/api/photos` 验证 Functions 与数据库已经连通。
6. 前端切换到云端 API 并完成管理员登录界面后，才会真正使用云端照片数据。

> 部署前请注意（截至 2026-12，具体以官方文档和控制台为准）：若平台加速区域包含中国大陆，项目域名/部署域名通常只能通过带有有效期的预览链接访问；要长期稳定地服务中国大陆用户，一般需要绑定已完成工信部 ICP 备案的自定义域名。平台规则可能调整，部署时请再次核对。

`.openai/hosting.json` 只是静态目录声明（`static.directory = "dist"`），不参与页面运行，也不是 EdgeOne 的配置文件。

## 第三方资源与许可

- `dist/great-vibes.ttf`：Great Vibes 字体，SIL Open Font License 1.1；许可全文见 [`dist/font-license.txt`](dist/font-license.txt)。
- `dist/vision/`：MediaPipe Tasks Vision 0.10.21 与 Hand Landmarker 模型，Apache License 2.0；版权与来源见 [`dist/vision/NOTICE.txt`](dist/vision/NOTICE.txt)，许可全文见 [`dist/vision/LICENSE.txt`](dist/vision/LICENSE.txt)。
- `dist/noel-48.mp3`：内置配乐文件，按仓库现状保留；仓库内未附该音频的单独授权说明，公开部署或再分发前建议确认其使用许可。
- 上述许可与声明文件应随源码一起保留，不要删除。

本仓库目前没有项目级 `LICENSE` 文件；项目代码的授权方式尚未声明。

## 已知限制与后续计划

- **前端尚未接入云端**：当前页面仍只读写浏览器 IndexedDB；云端后端与数据库尚未在 EdgeOne 上部署和验证，也没有管理员登录界面。
- 访客上传尚未实现；当前设计是“公开浏览、管理员写入”。如果以后需要访客上传，可以在此基础上增加访客上传口令或上传令牌。
- 当前前端仍未调用云端接口，因此还没有上传进度、网络中断提示、失败重试或云端错误提示；这些能力已包含在后端 API 中，等待部署和前端接入。
- 后端测试目前使用内存替身；还需要在绑定真实 PostgreSQL 和 Blob 的 EdgeOne 环境中完成验收测试。
- 仓库目前不包含浏览器端自动化端到端测试脚本。
- 后续计划：部署并验证云端后端 → 把 `main.js` 的本地存储改为调用 `/api`，加入加载状态、上传进度、错误与重试 → 在保持原有视觉、动画和交互的前提下完成手势与相册功能的回归测试。

## 开发约定

- 直接修改 `dist/` 中的前端源码；静态前端没有编译步骤。
- `dist/` 是部署目录，必须继续被 Git 跟踪，不要将其加入 `.gitignore`。
- 不要提交 `node_modules`、环境变量文件、密钥、本地日志或临时文件。相关规则已写入 `.gitignore`。
- 修改照片数量/大小/文字长度等限制时，要同时更新 `cloud-functions/api/[[default]].js` 与 `db/migrations/0001_album.sql`，并运行 `npm test`。
- 第三方资源升级时，请同步更新本文件中的版本与许可说明。
