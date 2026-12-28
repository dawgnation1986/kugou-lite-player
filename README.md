# 概念播放器 · Kugou Lite

**v1.3.0** · 拿来就能用的酷狗概念版第三方桌面播放器：**Vue 3 + Vite + TypeScript + Pinia** 前端，**Electron** 桌面外壳，后端是 **Express** 代理并内置 [KuGouMusicApi](https://github.com/MakcRe/KuGouMusicApi)（`platform=lite`，即酷狗概念版接口）。

界面走 KDE Breeze 的浅/深蓝灰路线：纯色分层、细边框、Lucide 线性图标、Inter + 系统字体，不做渐变霓虹和拟物玻璃。**登录/注册页保留 v1.1 的浅色双栏 + 三 tab 设计**（扫码登录 / 手机登录 / 注册账号），因为酷狗客户端注册接口不公开，注册 tab 只放 3 步官方指引，不伪造注册流程。

- GitHub 仓库：<https://github.com/dawgnation1986/kugou-lite-player>
- 最新版下载：<https://github.com/dawgnation1986/kugou-lite-player/releases/latest>
- v1.3.0 更新包：`release/KugouLitePlayer-1.3.0-win-x64.zip`

![发现音乐 · 场景电台（浅色）](screenshots/70-v13-discover-radio.png)

![沉浸播放页（模糊封面背景 + 大字歌词）](screenshots/40-immersive.png)

| 扫码登录 | 注册账号（官方指引） | 手机登录 |
| --- | --- | --- |
| ![扫码登录](screenshots/73-v13-login-qr.png) | ![注册](screenshots/74-v13-login-register.png) | ![手机登录](screenshots/75-v13-login-phone.png) |

---

## v1.3.0 更新内容

- **收藏到歌单多选 + 新建歌单**：弹窗改成可勾选多个歌单（全选 / 已选计数 / 串行提交并统计成功失败）；支持在弹窗内直接新建歌单并自动勾选；「我喜欢」行自动识别是否已红心，未红心会调用喜欢接口同步。
- **红心 / 喜欢同步酷狗「我喜欢」**：曲目列表、底部播放条、沉浸播放页三处都能点心形；登录后调用 `/api/me/likes` 写入或移出酷狗「我喜欢」歌单；底栏与播放页显示歌曲收藏数（`/api/track/collect-count`，如 `20万`）。
- **播放器继续补齐**：沉浸页歌手、专辑可点击跳转；更多菜单新增「查看歌手 / 查看专辑 / 复制歌曲信息」；沉浸页新增喜欢按钮 + 收藏数；播放条红心与收藏数联动。
- **发现页 / 场景电台**：发现页新增 9 个场景电台入口——**红心 Radio**、**小众 Radio**、热门、专注、运动、睡前、出行、宅家、欢聚；独立电台页 `/radio` 支持切换场景、播放全部、随机一首、换一批。
- **个人中心 `/profile`**：展示头像 / 昵称 / 签名 / UID / 性别 / 年龄 / 地区 / 粉丝关注；**VIP 类型与等级**（概念版会员：状态、付费类型、成长等级、成长值、到期时间、每日免费额度；酷狗主站会员：超级 VIP 标签、年费、类型码、会员等级、到期时间）；**听歌等级**与成长值进度、累计听歌时长；自建 / 收藏歌单数；**勋章墙**（图标、名称、等级别名、说明、NEW 标）；支持刷新资料与签到领 VIP。
- **常驻后台 + 系统托盘**：默认开启「关闭主窗口时最小化到托盘」，音乐和播放计时继续在后台跑；右键托盘图标有 **显示主窗口 / 当前歌曲 / 播放·暂停 / 上一首 / 下一首 / 喜欢·取消喜欢 / 关闭时最小化到托盘 / 退出概念播放器**；设置页新增「常驻后台与托盘」卡片（开关、立即隐藏到托盘、说明）。
- **登录 / 注册页还原**：去掉 v1.2 的暗色「注册指引」大卡片，改回 v1.1 的浅色双栏 + 三 tab（扫码 / 手机 / 注册）布局，功能逻辑保持原样。

---

## 功能清单

- **发现音乐**：每日推荐 30 首、**场景电台入口**、热门推荐歌单、榜单（前 3 张带 3 首可点播预览）、编辑精选。
- **每日推荐**：按用户口味生成的 30 首日推，显示预计时长，可整列播放。
- **私人漫游（FM）**：侧边栏「私人漫游」一键开始 / 换一批，旋转唱片动画，自动补齐专辑、时长、封面与 VIP 标记（`/api/fm` → `/personal/fm`）。
- **场景电台**：红心 Radio / 小众 Radio 走 `/ai/free/radio/song`（登录后按口味推荐，游客拿通用推荐），专注 / 运动 / 睡前 / 出行 / 宅家 / 欢聚等走 `/ai/free/scene/song`，缺失的专辑、封面、时长用 `/search` 补齐。
- **排行榜**：56 个酷狗榜单；前 16 个以卡片 + 曲目预览展示，其余收进「更多分类榜单」；支持加载更多。
- **搜索**：单曲 / 歌单 / 歌手 / 专辑四个 tab；顶部展示酷狗热搜与本地搜索历史；歌手卡片进歌手页（头像、粉丝数、歌曲/专辑数、简介、热门歌曲加载更多），专辑卡片进专辑页（封面、发行时间、简介、播放整张专辑）。
- **沉浸播放页**：点底部封面、歌名或歌词按钮进入 `/player`，整窗封面高斯模糊铺满背景；左侧大封面 + 歌名/歌手/专辑（可点击进歌手页、专辑页）+ 音质/试听/队列位置 chips + **喜欢 + 收藏数** + 添加到歌单 + 下一首播放；右侧大字号 KRC 逐字歌词（LRC 回退，点击跳转，滚动后 4.5 秒恢复居中）。
  - 顶栏：退出沉浸、评论抽屉（实时评论数、热门评论 / 加载更多 / 刷新）、添加到歌单、更多菜单（倍速 0.75x~2x，定时关闭：不开启 / 播完当前 / 15 / 30 / 60 分钟，**查看歌手 / 查看专辑 / 复制歌曲信息**）、全屏、播放队列抽屉。
  - 底部：半透明悬浮控制条（进度、播放模式、上一首/暂停/下一首、音质、静音、音量），适配最小窗口 1100×720。
  - `Esc` 按「更多菜单 → 评论抽屉 → 队列抽屉 → 退出全屏 → 返回上一页」逐层关闭。
- **播放条 / 队列**：底部播放条常驻；播放模式（列表循环 / 单曲循环 / 随机）、上一首/下一首、进度拖动、音量滑块、静音、队列弹层、下一首播放、添加到歌单、**红心 + 收藏数**。
- **添加到歌单弹窗**：登录后可用；多选歌单、全选、新建歌单、串行提交并提示成功 / 失败项；「我喜欢」与红心状态联动；只显示当前账号创建的歌单和「我喜欢」，不碰收藏歌单。
- **登录 / 注册（v1.1 浅色双栏风格）**：左侧深蓝灰品牌介绍区，右侧白色面板三 tab：
  - 扫码登录：2.2 秒轮询，处理过期 / 等待 / 已扫待确认 / 成功，白底二维码卡；
  - 手机登录：+86 手机号、短信验证码 + 60 秒倒计时、多账号选择；
  - 注册账号：3 步官方注册指引 + 打开酷狗官网注册按钮（酷狗没有公开网页注册接口，不做假注册/代填手机号）；
  - 首次发送验证码 / 登录前弹出协议确认弹窗；游客可直接「暂不登录，先逛逛」。
- **我的音乐**：登录后同步酷狗账号下的「我创建的歌单」与「我收藏的歌单」及云端播放历史；未登录时只展示本机最近播放。
- **个人中心**：见上方 v1.3.0 更新内容；未登录时显示登录引导。
- **本机偏好**：浅色 / 深色 / 跟随系统三选、标准 / 高品 / 无损 / Hi-Res 四档音质、播放模式、音量、队列、倍速、本机播放历史都存在本机 `localStorage`。
- **设置页**：主题卡片预览、音质选择、账号状态、每日 VIP 领取、退出登录、**常驻后台与托盘**、服务状态、**云端更新**、快捷键说明、免责声明。
- **云端更新**：自动检查 GitHub Release 并与当前版本比较；6 条线路：自动选择高速代理、gh-proxy.com、ghfast.top、ghproxy.net、github.moeyy.xyz、直连 GitHub；打开面板并行测速（ms / 不可用），可手动切换；下载进度、速度、总大小实时显示，已下载过秒完成，支持打开更新包所在文件夹。
- **快捷键**：`Space` 播放/暂停，`Ctrl+K` 聚焦搜索，`Ctrl+←/→` 上一首/下一首，`Esc` 逐层关闭，`F12` 开发者工具，`F5` 刷新。

---

## 快速开始

### 方式一：Windows 免安装包（推荐，打开即用）

1. 解压 `release/KugouLitePlayer-1.3.0-win-x64.zip`（或从 [GitHub Releases](https://github.com/dawgnation1986/kugou-lite-player/releases/latest) 下载）到任意目录（路径别带特殊符号即可）。
2. 双击 **`Kugou Lite Player.exe`**。
3. 程序会自动在 `127.0.0.1` 上挑一个空闲端口启动本地服务并加载界面。
4. **关闭窗口默认最小化到系统托盘继续播放**；需要彻底退出时，右键任务栏托盘图标 →「退出概念播放器」。不想常驻可到 设置 → 常驻后台与托盘 关掉开关，之后点 × 直接退出。

> - 首次启动若 Windows SmartScreen 提示「未知发布者」，点「更多信息 → 仍要运行」（exe 未做代码签名）。
> - 登录态与数据保存在 `%APPDATA%\Kugou Lite Player\data`，服务日志在 `%APPDATA%\Kugou Lite Player\logs\server.log`，桌面端设置（是否关闭到托盘）在 `%APPDATA%\Kugou Lite Player\desktop-settings.json`。
> - 这个包在 Linux 构建环境里打包并校验了内部文件结构，Electron 主进程/托盘/关闭隐藏逻辑在 Linux Xvfb + openbox 下实测通过（`Alt+F4` 关闭窗口后进程存活、`showWindow` 可从托盘恢复、播放不中断）；Windows 11 的资源管理器托盘右键菜单未在真实 Windows 机器上实机点过，如有异常先看日志并可在设置里关闭常驻。

### 方式二：源码一键启动（Windows，需要 Node.js 18+）

双击项目根目录的 **`start.bat`**。脚本会自动检查并补齐依赖、Electron 二进制、内置接口依赖和前端构建产物，然后启动桌面窗口。Electron 的 SmartScreen 提示是 exe 未签名导致的，与脚本无关；脚本只负责检查环境并启动。

Linux / macOS 用 `./start.sh`（需要图形桌面环境；无界面服务器上可用 `xvfb-run ./start.sh`）。

### 方式三：手动开发

```bash
npm install                      # 安装依赖（国内可加 --registry=https://registry.npmmirror.com）
npm run setup:api                # 安装 server/kugou-api 内的接口依赖
npm run server                   # 仅后端：http://127.0.0.1:5088
npm run dev                      # 仅前端 Vite 开发服务（代理到 5088）
npm run build                    # 构建前端到 dist/
npm run app                      # Electron 桌面窗口（自动启动本地服务）
```

---

## v1.3.0 界面截图

| 发现页 · 场景电台 | 场景电台 · 红心 Radio | 场景电台 · 专注 |
| --- | --- | --- |
| ![发现页](screenshots/70-v13-discover-radio.png) | ![红心 Radio](screenshots/71-v13-radio-red.png) | ![专注](screenshots/72-v13-radio-focus.png) |

| 添加到歌单 · 多选 + 新建 | 沉浸播放页 · 已喜欢 + 收藏数 | 更多菜单 · 歌手/专辑/复制信息 |
| --- | --- | --- |
| ![多选歌单](screenshots/85-v13-add-modal-selected.png) | ![沉浸播放页](screenshots/82-v13-immersive-liked.png) | ![更多菜单](screenshots/83-v13-player-more-v13.png) |

| 个人中心 · 头部 / VIP 面板 | 个人中心 · 勋章墙 / 资料 | 设置 · 常驻后台与托盘 |
| --- | --- | --- |
| ![个人中心上](screenshots/87-v13-profile-top.png) | ![个人中心下](screenshots/88-v13-profile-bottom.png) | ![托盘设置](screenshots/89-v13-settings-tray-logged.png) |

| 登录 · 扫码 | 登录 · 注册账号 | 登录 · 手机号 |
| --- | --- | --- |
| ![扫码](screenshots/73-v13-login-qr.png) | ![注册](screenshots/74-v13-login-register.png) | ![手机](screenshots/75-v13-login-phone.png) |

### Electron 桌面端实测（v1.3.0，Linux Xvfb + openbox）

| Electron · 发现音乐 | Electron · 设置（托盘卡片） | Electron · 场景电台播放中 |
| --- | --- | --- |
| ![Electron 首页](screenshots/90-electron-v13-home.png) | ![Electron 设置](screenshots/91-electron-v13-settings-tray.png) | ![Electron 电台](screenshots/92-electron-v13-radio-playing.png) |

> 说明：v1.3.0 的游客态页面（发现页、场景电台、红心 Radio、登录页）连的是真实酷狗接口；个人中心、红心同步、多选歌单等需要登录态的页面，是在浏览器里用接口 mock 回归的 UI 和交互，真实账号的登录态写接口（`/api/me/profile`、`/api/me/likes`、`/api/me/playlists/create`）按酷狗概念版 APK 和既有接口字段做了兼容兜底，但没有在真实登录账号上实测过，第一次用自己的账号登录时建议先看一眼个人资料页、点一次红心和新建歌单。

---

## 历史版本界面截图（v1.2.0 及更早）

| 私人漫游 FM | 酷狗热搜 | 歌手页 |
| --- | --- | --- |
| ![私人漫游](screenshots/50-fm.png) | ![热搜](screenshots/51-search-hot.png) | ![歌手页](screenshots/53-artist.png) |

| 专辑页 | 沉浸播放页 · 评论抽屉 | 更多菜单 · 倍速/定时关闭 |
| --- | --- | --- |
| ![专辑页](screenshots/55-album.png) | ![评论](screenshots/56-player-comments.png) | ![更多](screenshots/57b-player-more-rate-sleep.png) |

| 设置 · 云端更新 | 搜索歌手 | 搜索专辑 |
| --- | --- | --- |
| ![云端更新](screenshots/58-settings-update.png) | ![搜索歌手](screenshots/52-search-singer.png) | ![搜索专辑](screenshots/54-search-album.png) |

| 每日推荐 | 排行榜 | 歌单详情 |
| --- | --- | --- |
| ![每日推荐](screenshots/22-daily.png) | ![排行榜](screenshots/06-ranks.png) | ![歌单](screenshots/02-playlist.png) |

---

## 项目结构

```text
kugou-lite-player/
├─ electron/
│  ├─ main.cjs                 # 主进程：单实例、选空闲端口、拉起本地服务、外链拦截、F12/F5、托盘与关闭隐藏、桌面设置持久化
│  └─ preload.cjs              # contextBridge 暴露 window.kgDesktop（托盘状态、托盘命令、closeToTray 设置、隐藏/显示窗口）
├─ server/
│  ├─ index.cjs                # Express 4 后端：/api/* 聚合、会话持久化、试听判断、子进程守护、收藏/资料/电台新路由
│  └─ kugou-api/               # 内置 KuGouMusicApi v1.6.3（MIT，platform=lite）+ 新增勋章模块 user_medals / user_medal_total
├─ src/
│  ├─ api/index.ts             # 前端 API 封装与类型
│  ├─ stores/                  # Pinia：user（会话/歌单/红心/个人资料）、player、ui（设置/托盘设置/弹窗）、toast
│  ├─ views/                   # 16 个页面：发现、每日、私人漫游、场景电台、歌单、榜单、榜单详情、搜索、歌手、专辑、我的歌单、最近播放、沉浸播放页、个人主页、设置、登录
│  ├─ components/              # 侧边栏、顶栏、播放条、队列面板、曲目列表、添加到歌单弹窗、歌单卡、榜单卡、封面等
│  └─ styles/                  # tokens.css（Breeze 浅/深色变量）+ base.css
├─ scripts/afterPack.cjs       # 打包钩子：无 wine 环境下用 resedit 写入 exe 图标和版本信息
├─ build/icon.png|ico          # 应用图标
├─ screenshots/                # 走查截图（Chromium + Electron）
├─ start.bat / start.sh        # 源码一键启动
└─ release/                    # 打包输出
```

---

## 后端接口

前端只调用本地 Express 的 `/api/*`，不直接接触酷狗接口和登录 Cookie。Express 负责：

1. 用 `process.execPath`（打包后是 Electron exe 本身，`ELECTRON_RUN_AS_NODE=1`）启动 `server/kugou-api/app.js` 子进程，环境变量固定 `platform=lite`，异常退出自动重启；
2. 把酷狗返回的复杂结构整理成前端好用的数据；
3. 把登录态写在服务端 `data/session.json`，浏览器端只拿到「是否已登录 / 昵称 / 是否 VIP」摘要。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 服务状态（`apiReady`、`apiVersion`、`platform`、`lastApiError`、`version`） |
| GET | `/api/session` | 当前登录摘要（不含 Cookie/Token） |
| GET | `/api/login/qr/new` | 生成登录二维码，返回 `key`、`url`、base64 `image` |
| GET | `/api/login/qr/check?key=` | 轮询扫码状态：`0` 过期 / `1` 等待 / `2` 已扫待确认 / `4` 成功 |
| POST | `/api/login/cellphone/send` | 发送手机验证码，body `{ mobile }` |
| POST | `/api/login/cellphone` | 手机号登录，body `{ mobile, code, userid? }` |
| POST | `/api/logout` | 退出登录并清空服务端会话 |
| GET | `/api/home` | 首页聚合：每日推荐、推荐歌单、前 3 个榜单（带 3 首预览）、编辑精选 |
| GET | `/api/ranks?preview=16` | 榜单列表；前 N 个（默认 16，最大 20）补 3 首可播放预览 |
| GET | `/api/ranks/:id?page=&pagesize=` | 榜单详情与曲目分页 |
| GET | `/api/playlists/:id?listid=&name=` | 歌单详情与曲目 |
| GET | `/api/search?keyword=&type=song\|special\|singer\|album&page=&pagesize=` | 搜索单曲 / 歌单 / 歌手 / 专辑 |
| GET | `/api/search/hot` | 酷狗热搜榜关键词 |
| GET | `/api/fm` | 私人漫游 FM（返回 `tracks[]`，已补齐专辑/封面/时长/mixId） |
| GET | `/api/radio/scenes` | 场景电台列表（`red_heart_radio` / `niche_radio` / `hot` / `focus` / `sport` / `sleep` / `travel` / `home` / `party`，缓存 10 分钟） |
| GET | `/api/radio/songs?tagid=&pagesize=` | 指定场景歌曲（`/ai/free/scene/song`，缺字段用 `/search` 补齐） |
| GET | `/api/radio/radio?mode=normal\|small&action=login` | 红心 Radio（`normal`）/ 小众 Radio（`small`），调 `/ai/free/radio/song`；游客返回通用推荐 |
| GET | `/api/comments/count?mixId=&hash=` | 歌曲评论数 |
| GET | `/api/comments?mixId=&page=&pagesize=` | 歌曲评论列表（昵称、头像、时间、点赞数、IP 属地、回复数） |
| GET | `/api/artists/:id?page=&pagesize=` | 歌手详情 + 热门歌曲（`/artist/detail` + `/artist/audios`） |
| GET | `/api/albums/:id?page=&pagesize=` | 专辑详情 + 曲目（`/album` + `/album/songs`） |
| GET | `/api/lyric?hash=&name=&artist=` | 歌词（优先 KRC，回退 LRC） |
| GET | `/api/song/url?hash=&quality=&albumId=&mixId=` | 获取播放地址（按 128k → 高品 → 无损 → 蝰蛇 逐级降级） |
| GET | `/api/track/collect-count?mixId=` | 歌曲收藏数（调 `/favorite/count`，返回 `count` 与 `countText`） |
| GET | `/api/me/profile` | 个人资料聚合：`profile`、`vip`（概念版会员 + 主站会员）、`grade`（听歌等级/成长值/时长）、`medals`（勋章墙），需登录 |
| GET | `/api/me/playlists` | 我创建和收藏的歌单（需登录） |
| GET | `/api/me/history` | 云端播放历史（需登录） |
| POST | `/api/me/play` | 上报播放记录，body `{ mxid }` |
| POST | `/api/me/playlists/tracks/add` | 添加歌曲到歌单，body `{ listid, track: { hash, name, albumId, mixId } }` |
| POST | `/api/me/playlists/create` | 新建歌单，body `{ name, isPri? }`，返回 `listid` |
| GET | `/api/me/likes` | 获取「我喜欢」歌单：`listid`、`total`、`items`、`hashes`、`fileMap`，需登录 |
| POST | `/api/me/likes` | 红心 / 取消红心，body `{ track: { hash, name, albumId, mixId, fileId? }, liked, fileId? }`，需登录 |
| GET | `/api/me/vip` | 查询 VIP 状态 |
| POST | `/api/me/vip/claim` | 领取每日 VIP 时长 |
| GET | `/api/update/routes` | 云更新线路列表（当前版本、仓库、6 条线路） |
| GET | `/api/update/probe` | 并行测速所有线路（访问 `releases.atom`，返回 `ok` / `ms` / `error`） |
| GET | `/api/update/check?route=` | 检查 GitHub Release 最新版本（解析 atom，不依赖 api.github.com） |
| POST | `/api/update/download` | 后台下载更新包到 `data/updates/`，body `{ route, force? }` |
| GET | `/api/update/download/status` | 下载状态（状态、进度、速度、已下载/总大小、文件路径） |
| POST | `/api/update/open-folder` | 在系统文件管理器中定位更新包 |
| ALL | `/api/kg/*` | 透传其他 KuGouMusicApi 接口 |

实现细节：

- **红心同步**：`POST /api/me/likes` 喜欢时调 `/playlist/tracks/add?listid=<我喜欢>&data=name|hash|albumId|mixId`；取消喜欢优先用 `fileId` 调 `/playlist/tracks/del?listid=&fileids=`，缺 `fileId` 会回查「我喜欢」列表或原始曲目信息。`fileId` 已补进统一曲目结构 `normTrack`。
- **勋章**：APK 里确认的 `/medal/v2/user_center/my_medals`（POST，Android 加密）和 `/medal/v2/medal/user_total`（GET）封装为 `server/kugou-api/module/user_medals.js`、`user_medal_total.js`；`/api/me/profile` 会并发请求 `/user/detail`、`/user/batch/union/vipinfo/v1`、`/youth/union/vip`、`/user/grade/info`、`/user/medal/total`、`/user/medals`，各字段都做了多套命名兜底解析。
- **试听判断**：酷狗对无版权/VIP 曲目会返回 `/p_0_xx/` 路径的试听流，后端据此标注 `trial`，前端显示「试听」标签；不调用匿名会弄崩 KuGouMusicApi 的 `/song/url/auth/merge`。
- **榜单预览缓存**：`/rank/audio?pagesize=3` 的结果按榜单 id 缓存 10 分钟；场景电台列表缓存 10 分钟。
- **会话文件**：`data/session.json`（源码模式在项目 `data/`，安装版在 `%APPDATA%\Kugou Lite Player\data\`）。
- **端口**：后端默认 `5088`（`PORT` 可改）；Electron 每次启动挑一个空闲端口传给后端。

登录后能同步的是**酷狗账号侧的数据**：我创建的歌单、收藏歌单、红心「我喜欢」、云端播放历史，以及每日推荐的口味。主题、音量、音质选择、播放队列、本机历史、是否关闭到托盘这类应用设置只存在本机（`localStorage` / `desktop-settings.json`），不写回酷狗账号。

---

## 常驻后台与托盘

- 设置页「常驻后台与托盘」开关与托盘右键菜单里的「关闭窗口时最小化到托盘」是同一份状态：主进程保存在 `desktop-settings.json`（默认开启），渲染进程同步到 `localStorage`，任一边改动会经 IPC 广播给另一边。
- 关闭主窗口（点 × / `Alt+F4`）时只隐藏窗口，不销毁渲染进程：音乐播放、播放计时、定时关闭继续运行；Windows 首次隐藏会弹一次托盘气泡提示。
- 托盘右键菜单会随播放状态动态重建：当前歌曲名、播放/暂停文案、喜欢/取消喜欢文案都会跟着变；tooltip 也同步显示当前播放状态。
- 渲染进程通过 `window.kgDesktop.updateTrayState(...)` 上报 `hasTrack / playing / title / artist / liked`；主进程通过 `tray:command` 下发 `toggle-play / prev / next / toggle-like / show-window`，由 `App.vue` 统一分发到播放器、用户红心逻辑。
- 真正退出走托盘菜单「退出概念播放器」；`before-quit` 会置退出标记，`will-quit` 回收本地服务子进程（Linux 下不要用 `kill -9` 强杀主进程，否则子进程可能残留）。

---

## 打包 Windows 包

```bash
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ \
ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/ \
npx electron-builder --win zip --x64
```

- 输出：`release/KugouLitePlayer-1.3.0-win-x64.zip`（约 152 MB）。
- 配置在 `package.json` 的 `build` 字段：`asar: false`（本地服务子进程需要读取真实文件）、只带 `dist/`、`server/`、`electron/`、`build/icon.*`，排除接口仓库的 `docs/` 与 `.github/`。
- 本机没有 wine，所以设置 `signAndEditExecutable: false` 跳过 rcedit，再由 `scripts/afterPack.cjs` 用纯 JS 的 `resedit` 把 `build/icon.ico`（7 个尺寸）和版本信息写进 exe。
- exe 未做代码签名，Windows SmartScreen 可能提示未知发布者，属正常现象。

---

## 云更新说明

- 更新源固定为 `https://github.com/dawgnation1986/kugou-lite-player`（可用环境变量 `KG_UPDATE_REPO=owner/repo` 覆盖），不需要在客户端里填 Token；仓库公开后 Release 资产任何人可下载。
- 线路列表（`server/index.cjs` 的 `UPDATE_ROUTES`）：

| id | 名称 | 说明 |
| --- | --- | --- |
| `auto` | 自动选择高速代理 | 打开面板时并行测速，自动使用最快可用线路（推荐） |
| `ghproxy` | gh-proxy.com | `https://gh-proxy.com/` 加速下载 |
| `ghfast` | ghfast.top | `https://ghfast.top/` 备用加速 |
| `ghproxy-net` | ghproxy.net | `https://ghproxy.net/` 备用加速 |
| `moeyy` | github.moeyy.xyz | `https://github.moeyy.xyz/` 公益加速 |
| `direct` | 直连 GitHub | 不经过代理，适合能直接访问 GitHub 的网络 |

- 测速方法：对每条线路请求 `https://<proxy>/https://github.com/<repo>/releases.atom`（直连为 GitHub 原地址），6 秒超时，返回 200 且包含 `<feed` 视为可用，按耗时升序排列。
- 下载文件命名固定为 `KugouLitePlayer-<version>-win-x64.zip`，保存到数据目录 `updates/`，先写 `.part` 再重命名；已存在完整文件时直接秒完成。

---

## 常见问题

- **界面白屏 / 启动后立即退出**：看 `%APPDATA%\Kugou Lite Player\logs\server.log`（开发模式直接打印在终端）；常见原因是端口被占用或杀毒软件拦截了子进程。
- **点 × 之后程序好像没退出**：这是 v1.3.0 的常驻后台行为，窗口隐藏到托盘继续播放；右键托盘图标 →「退出概念播放器」才是真退出，或在设置里关闭「关闭主窗口时最小化到托盘」。
- **托盘图标不见了 / 右键没菜单**：Windows 11 可能把新图标收进了任务栏右下角的 `^` 溢出面板，拖出来即可；如果仍异常，可先用 设置 → 常驻后台与托盘 → 关闭开关，并反馈日志里的 `[electron]` 记录。
- **封面、头像不显示**：酷狗图片走 CDN（`imge.kugou.com` 等）。如果本机网络对 HTTPS 做了代理替换证书，Electron 会拒绝加载图片，可检查系统时间/代理设置。
- **扫码登录过期**：登录页每 2.2 秒轮询，状态 `0` 时点「刷新二维码」即可。
- **个人中心 / 勋章 / 红心同步异常**：这些是登录态接口，首次用真实账号登录后如某个字段为空或提示失败，先点个人中心「刷新资料」；接口多套字段已做兜底，仍失败可把日志里的请求错误发出来排查。
- **评论点赞**：当前只展示评论数与点赞数，没有找到酷狗评论点赞的公开接口，所以没有做点击点赞。
- **登录后仍无法播放 VIP 歌**：接口层拿不到完整音源时会返回试听流并显示「试听」标签，本项目不做 VIP 破解。
- **换电脑后登录态没了**：会话保存在本机 `data/session.json`，不会跟随压缩包迁移，重新扫码即可。
- **云更新显示「仓库还没有发布 Release」**：确认仓库已发布 Release 且资产名包含 `KugouLitePlayer-<版本>-win-x64.zip`；也可以换一条下载线路再点「检查更新」。
- **某条线路显示「不可用」**：代表当前网络 6 秒内没连上该代理，属正常现象，换其他线路或直连即可。
- **如何升级**：设置 → 云端更新 → 下载更新包 → 打开所在文件夹 → 解压 zip → 退出旧版本后用新文件覆盖原程序目录（`data/` 目录可保留，不影响登录态和歌单）。

---

## 免责声明

本项目是第三方开源客户端，与酷狗音乐、酷狗概念版官方无关，仅用于学习研究和个人非商业使用；不提供或破解 VIP 音源，音乐、歌词、封面、勋章图标等版权归酷狗及各权利人所有。登录凭证只保存在本机 `data/session.json`，不会上传到任何第三方服务器。