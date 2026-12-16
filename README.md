# 萌宠旅行大师

从自己的 3D 小家出发，规划行程、记录日程、查询全球城市天气、收藏地标，并在示例城市中漫游打卡。支持账号数据同步、AI 答疑与工作助手，以及可安装的 PWA 离线应用。

## 1. 环境要求

- Node.js 20.19+（建议使用当前 LTS 版本）
- npm 10+
- 一个 Supabase 项目，用于账号、云数据和 Edge Functions
- OpenWeatherMap 与 DeepSeek 密钥仅在 Supabase 服务端配置，不写入前端

## 2. 本地启动

在项目根目录执行：

```bash
npm install
cp .env.example .env.local
```

编辑 `.env.local`：

```dotenv
VITE_SUPABASE_URL=https://你的项目编号.supabase.co
VITE_SUPABASE_ANON_KEY=你的-publishable-或-anon-key
```

`VITE_SUPABASE_ANON_KEY` 只能使用 Supabase 的 **Publishable Key** 或旧版 **anon key**，不能使用 `service_role`、Secret Key 或第三方私密密钥。

启动开发服务：

```bash
npm run dev -- --host 0.0.0.0 --port 7100
```

电脑访问 `http://localhost:7100/`；同一局域网内的手机可访问 `http://电脑局域网IP:7100/`。开发模式适合调试，PWA 离线验收请使用下面的正式构建。

## 3. Supabase 初始化

### 数据表和权限

1. 打开 Supabase Dashboard → **SQL Editor**。
2. 新建查询，粘贴并执行 `supabase/schema.sql` 全文。
3. 脚本包含数据表、索引、触发器及 RLS 策略，可重复执行，不会主动清空既有数据。
4. 检查 `travel_plans`、`plan_items`、`calendar_events`、`user_favorites` 等表均已启用 RLS。

账号使用 Supabase Auth；用户行程、日程、收藏等数据按用户隔离。应用也使用本机 IndexedDB／SQL.js 保存数据并进行同步，但本地 Supabase 不能替代其他玩家可访问的云端 Supabase 项目。

### 服务端密钥

```bash
cp supabase/.env.example supabase/.env
```

在 `supabase/.env` 填入真实的 `OPENWEATHER_API_KEY`、`DEEPSEEK_API_KEY`，并按需设置 `DEEPSEEK_MODEL`。此文件已被 `.gitignore` 排除，不要提交或发给玩家。

安装并登录 Supabase CLI 后，在项目根目录执行：

```bash
supabase link --project-ref 你的项目编号
supabase secrets set --env-file supabase/.env
supabase functions deploy weather
supabase functions deploy ai-chat
```

也可以分别在 Dashboard → **Edge Functions** → **Secrets** 中配置密钥并部署两个函数。天气与 AI 请求由函数转发，浏览器不会拿到这两个第三方密钥。

## 4. 检查与正式构建

```bash
npm run lint
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
```

- `npm run lint`：ESLint 静态检查。
- `npm run build`：TypeScript 检查、Vite 构建和 Service Worker 生成。
- `npm run preview`：在本机验证正式包；预览地址为 `http://127.0.0.1:4173/`。
- 可部署成品位于 `dist/`，不要直接把项目源码目录当作网站根目录上传。

正式构建会生成 manifest、`sw.js`、图标及哈希资源文件。每次发布都应重新执行完整构建。

## 5. 静态网站部署

将 `dist/` 内全部文件上传到静态托管服务，并满足：

1. 使用 HTTPS；`localhost` 仅用于本机开发。Service Worker 在普通 HTTP 公网环境下不可用。
2. 所有应用路由回退到 `index.html`，避免直接打开 `/room`、`/explore/beijing` 时返回 404。
3. 保留生成的文件名和目录结构，尤其是 `assets/`、`models/`、`icons/` 与 `sw.js`。
4. HTML 使用较短缓存或不缓存；带哈希的静态资源可以长期缓存。不要长期缓存 `sw.js` 和 manifest。
5. 若使用自定义域名，在 Supabase Auth 的 Site URL／Redirect URLs 中加入正式域名。

Netlify 可添加 `public/_redirects`：

```text
/* /index.html 200
```

Vercel 可配置 rewrite：来源 `/(.*)`，目标 `/index.html`。其他 Nginx／对象存储服务也应配置等价的 SPA fallback。

发布新版本时上传完整的新 `dist/`。Service Worker 更新后，建议玩家重新打开应用，使新资源完成接管。

## 6. 安装到桌面或手机

先通过 HTTPS 打开已部署网站，并等待首次资源加载完成。

### Windows／macOS／Linux

在支持 PWA 的 Chrome、Edge 等浏览器中，点击地址栏的安装图标，或打开应用内 **设置 → 安装应用**。部分浏览器会显示手动安装说明。

### Android

在 Chrome 中打开浏览器菜单，选择 **安装应用** 或 **添加到主屏幕**，确认后即可从桌面启动。

### iPhone／iPad

使用 Safari 打开网站，点击 **分享 → 添加到主屏幕**。安装后从主屏幕图标启动。

浏览器是否显示直接安装按钮由系统和浏览器决定；没有出现时按上述手动步骤操作。

## 7. 离线范围与缓存

- 首次使用必须联网，以完成应用与模型资源下载。
- 当前核心预缓存约 **69.8 MB**，包含应用代码、字体、SQL WASM、小屋资源和北京核心模型。
- 其余城市资源在访问后按 CacheFirst 策略缓存，最多 120 项，保留 30 天。
- 已缓存的应用页面、基础漫游资源，以及保存在本机的行程、备忘和收藏可离线读取。
- 天气、AI、注册登录及云同步需要网络；离线期间的数据恢复联网后再同步。
- 清理浏览器网站数据会删除离线资源和本机数据。设备存储不足时，浏览器也可能自动清理缓存。

## 8. 操作说明

- 小屋：靠近书桌、日历、落地窗、收藏柜等物件后，按提示交互。
- 漫游：W／A／S／D 或方向键按屏幕方向移动；拖动视野区域旋转镜头；V 切换视角，G 切换全局视角。
- 景点：靠近地标后可打卡、收藏或进入 **详观**；详观支持拖动 360° 旋转、滚轮／双指缩放、预设视角及日间／夕照／夜色切换。
- 弹窗：Escape 关闭；工具栏可收起，减少画面遮挡。
- AI 助手：分为“答疑”和“工作”两种状态；工作指令生成操作方案，经确认后执行。右上角“历史”可按日期查看两种模式的过往对话；每天自动开启新对话，同日重开仍保留当前记录。

## 9. PWA 与原生安装包

当前交付是 **可安装 PWA**，不是 APK、AAB 或 IPA，也未发布到应用商店。PWA 可直接部署给其他人安装使用，无需依赖开发者的电脑持续运行。

如后续需要商店安装包，可在本项目和正式 HTTPS 地址的基础上接入 Capacitor，分别生成 Android 与 iOS 工程；这属于额外的原生打包、签名与商店审核流程。

## 10. 项目结构

```text
src/
  components/    通用面板、AI、PWA、详观等组件
  game/          Three.js 场景、碰撞、角色和交互
  hooks/         数据同步与应用状态
  lib/           Supabase、本地数据、天气、行程等逻辑
  pages/         登录、小屋、城市漫游页面
public/
  icons/         安装图标
  models/        家具、自然、城市和地标模型
supabase/
  schema.sql     数据表、索引、触发器与 RLS
  functions/     weather、ai-chat 及共享安全逻辑
vite.config.ts   构建、分包、PWA 与缓存配置
```

## 11. 发布前检查清单

- [ ] `npm run lint` 与 `npm run build` 通过
- [ ] 正式域名使用 HTTPS，深层路由刷新不返回 404
- [ ] `.env.local` 只含 Supabase URL 和公开密钥
- [ ] OpenWeatherMap／DeepSeek 密钥仅存在服务端 Secrets
- [ ] 两个 Edge Functions 已部署，天气和 AI 请求可用
- [ ] RLS 已启用，并用两个不同账号验证数据互不可见
- [ ] 首次在线加载后，断网重新打开可进入已缓存应用
- [ ] 分别检查手机窄屏、桌面、详观旋转与弹窗退出
- [ ] 使用新账号完整走通注册、行程、收藏、打卡及同步流程

## 12. 发布记录

各次功能更新、数据说明和验证结果见 [发布说明](RELEASE_NOTES.md)。
