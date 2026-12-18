# 星尘成树 · Stardust Noel

> 只属于你的圣诞 —— 一个以圣诞树、星尘与照片回忆为主题的互动网页。

本分支基于 `517929f`，实现邀请码注册和多人云相册。仅在本地内存数据库、模拟 Blob 与浏览器中验证。新增的 `0002_auth.sql` 尚未执行，分支未上线。

## 当前功能

- **圣诞树与星尘**：Canvas 2D + WebGL 渲染，支持拖动旋转圣诞树、散开星尘、聚成圣诞树、点亮心愿。
- 访客公开浏览。用管理员签发的一次性邀请码注册后，用户可以上传和管理自己的照片。上传后立即公开。
- 圣诞树和“散开星尘”共用当前页，每页最多 12 张。底部箭头翻页，放大查看支持跨页切换。没有精选过滤。
- 管理员可以生成、查看和停用邀请码，隐藏、恢复和删除照片，封禁与解封用户，修改全局祝福。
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
| 手势识别 | MediaPipe Tasks Vision 0.10.21（`HandLandmarker`，本地 WASM + 模型，CPU 推理） |
| 云端后端 | EdgeOne Makers Cloud Functions（Node.js，入口 `cloud-functions/api/[[default]].js`） |
| 云端数据库 | EdgeOne Makers PostgreSQL，通过 `@edgeone/makers-pg` 访问；迁移位于 `db/migrations/` |
| 云端照片存储 | EdgeOne Makers Blob，通过 `@edgeone/pages-blob` 访问；照片文件不放入数据库 |
| 会话 | 用户与管理员分用 `stardust_user` 和 `stardust_admin`，均为 HttpOnly Cookie，HTTPS 下启用 Secure |
| 构建与依赖 | 静态前端本身不需要编译；根目录 `package.json` 用于后端依赖安装、检查和测试。`npm run build` 只验证 `dist/` 完整性 |
| 音乐/字体 | HTML5 `<audio>` 加载本地 MP3；本地字体 `great-vibes.ttf` |

## 本地运行

### 静态前端

前端无需构建。单独托管 `dist/` 可以预览场景和示例插画，账号和相册需要同源 `/api`。要测试完整交互，可使用下面的浏览器测试。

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

测试传入专用配置和存储替身，无需填写真实环境变量。

```bash
npm ci
npm test
npm run build
```

- `npm test` 使用 Node 内置测试运行器，覆盖验证规则、会话 Cookie、管理员登录、照片 API 的增删改查、JPEG 校验、照片数量上限等（使用内存数据库和 Blob 替身）。
- `npm run build` 检查 `dist/` 和云端后端必要文件是否存在。
- `npm run secret` 会生成一个随机的会话签名密钥，可用于配置 `ALBUM_SESSION_SECRET`。

可选浏览器验证需要本地 Playwright Core 和 Chrome。在项目根目录运行以下命令，参数依次为 Playwright Core 入口、Chrome 可执行文件，可追加截图目录。所有页面请求都在测试内拦截，API 调用与单元测试共用同一套内存替身。

```sh
node tests/browser-smoke.mjs "<playwright-core/index.mjs 路径>" "<Chrome 路径>"
```

## 项目结构

```text
.
├── dist/                         可直接部署的静态前端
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
├── cloud-functions/
│   └── api/[[default]].js        云端相册 API（/api/*）
├── db/
│   └── migrations/
│       ├── 0001_album.sql        已有表结构、RLS 与触发器
│       └── 0002_auth.sql         新增账号、邀请码、配额、照片归属与可见性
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

## 数据、权限与配额

- `album_settings.user_limit` 和 `global_limit` 默认分别为 1 和 300。管理员上传只占全局配额。隐藏照片仍计入配额，删除释放名额。数据库触发器在事务锁内校验上限。
- 用户名经过 NFKC 规范化和小写转换，数据库唯一约束防止重名。密码使用随机盐和异步 scrypt。注册函数锁定邀请码行，创建账号和核销在同一事务完成。
- 邀请码由服务端签名密钥与随机 ID 派生，表中保存摘要。管理员只能再次查看有效码。更换签名密钥会使现有会话和未使用的邀请码失效。
- 封禁会更新用户会话版本，解封后需重新登录。已发布照片的隐藏由管理员单独操作。仅本人和管理员可查看隐藏照片，原图和缩略图同样校验权限。
- 大图与缩略图分别写入 Blob。新上传要求两份 JPEG，前端生成最长边 1440 和 384 像素的版本，单文件上限分别为 4 MiB 和 256 KiB。历史照片归管理员管理，缺少缩略图时回退到原图。
- 相册数据保存在启用 RLS 的表中，前端只调用同源接口。照片说明最多 66 个字符，全局祝福最多 90 个字符。

## 同源 API

| 方法与路径 | 用途 |
| --- | --- |
| `GET /api/health` | 存活检查 |
| `POST /api/auth/register` | 提交 username、password、inviteCode，自动登录 |
| `POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me` | 用户登录、退出、当前身份 |
| `POST /api/admin/login`、`POST /api/admin/logout`、`GET /api/admin/session` | 管理员登录、退出和会话 |
| `GET /api/photos?limit=12&cursor=0&scope=published` | 公开页。mine 仅本人，all 仅管理员。返回 photos、total、nextCursor、globalLimit、globalUsed、userLimit、userUsed 等 |
| `GET /api/photos/:id/image?size=thumb` | 缩略图，省略 size 读取大图 |
| `POST /api/photos` | multipart 传入 photo、thumbnail、caption 和可选 UUID id，重试复用 id |
| `PUT /api/photos/:id`、`DELETE /api/photos/:id` | 本人或管理员改说明、删除 |
| `PUT /api/settings` | 管理员修改 greeting |
| `GET /api/admin/invites`、`POST /api/admin/invites`、`PUT /api/admin/invites/:id` | 分页查看、生成、停用（disabled 为 true） |
| `GET /api/admin/users`、`PUT /api/admin/users/:id` | 用户列表和封禁开关 banned |
| `PUT /api/admin/photos/:id` | 隐藏开关 hidden |

分页请求的 limit 范围为 1–24，cursor 是按创建时间和 ID 降序排序后的偏移量。数据在翻页期间增删时，页边界可能移动。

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

本分支新增 `0002_auth.sql`，依赖已有的 `0001_album.sql`。前端、API 和迁移须按同一版本验收。静态预览无法提供云端接口。

## 第三方资源与许可

- `dist/great-vibes.ttf`：Great Vibes 字体，SIL Open Font License 1.1；许可全文见 [`dist/font-license.txt`](dist/font-license.txt)。
- `dist/vision/`：MediaPipe Tasks Vision 0.10.21 与 Hand Landmarker 模型，Apache License 2.0；版权与来源见 [`dist/vision/NOTICE.txt`](dist/vision/NOTICE.txt)，许可全文见 [`dist/vision/LICENSE.txt`](dist/vision/LICENSE.txt)。
- `dist/noel-48.mp3`：内置配乐文件，按仓库现状保留；仓库内未附该音频的单独授权说明，公开部署或再分发前建议确认其使用许可。
- 上述许可与声明文件应随源码一起保留，不要删除。

本仓库目前没有项目级 `LICENSE` 文件；项目代码的授权方式尚未声明。

## 待验证事项

- 内存替身不执行 SQL，无法验证平台角色授权、RPC 返回格式、真实事务竞争和 Blob 行为。需在获准的隔离环境中单独验证。
- 登录失败计数和并发哈希限制按函数实例生效，跨实例限流仍需平台或共享存储支持。
- 客户端生成缩略图，服务端只检查文件类型、大小和 JPEG 文件头。正式开放前可考虑服务端解码和重新生成缩略图。
- Blob 与数据库之间没有跨服务事务。数据库提交结果未知时保留文件，后续需核对孤立对象。更换照片会先删除旧照片，再上传新照片。

## 开发约定

- 直接修改 `dist/` 中的前端源码；静态前端没有编译步骤。
- `dist/` 是部署目录，必须继续被 Git 跟踪，不要将其加入 `.gitignore`。
- 不要提交 `node_modules`、环境变量文件、密钥、本地日志或临时文件。相关规则已写入 `.gitignore`。
- 已执行的数据库迁移保持不变。如需调整表结构，请新增迁移并同步测试。
- 第三方资源升级时，请同步更新本文件中的版本与许可说明。
