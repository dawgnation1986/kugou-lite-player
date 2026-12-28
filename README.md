# 概念播放器 · Kugou Lite

**v1.2.0** · 一套拿来就能用的酷狗概念版第三方桌面播放器：**Vue 3 + Vite + TypeScript + Pinia** 前端，**Electron** 桌面外壳，后端用 **Express** 代理并内置 [KuGouMusicApi](https://github.com/MakcRe/KuGouMusicApi)（`platform=lite`，即酷狗概念版接口）。

主界面走 KDE Breeze 的浅/深蓝灰路线：纯色分层、细边框、Lucide 线性图标、Inter + 系统字体，不做渐变霓虹和拟物玻璃；**登录/注册页按酷狗概念版重做**（暗色舞台光束 + 蓝色唱片 + 玻璃面板 + 白蓝胶囊按钮 + 协议确认弹窗）；播放器功能对齐概念版：**沉浸播放页、私人漫游 FM、歌曲评论、歌手/专辑搜索与详情页、热搜与搜索历史、倍速、定时关闭**，以及**云更新**（GitHub Release 检查、测速选线、自动/手动代理或直连下载）。

- GitHub 仓库：<https://github.com/dawgnation1986/kugou-lite-player>
- 最新版下载：<https://github.com/dawgnation1986/kugou-lite-player/releases/latest>
- v1.2.0 更新包：`release/KugouLitePlayer-1.2.0-win-x64.zip`

![发现音乐（浅色）](screenshots/01-discover.png)

![沉浸播放页（模糊封面背景 + 大字歌词）](screenshots/40-immersive.png)

| 登录首屏（概念版风格） | 手机号登录 | 协议确认弹窗 |
| --- | --- | --- |
| ![登录首屏](screenshots/15-login-welcome.png) | ![手机号登录](screenshots/14-login-phone.png) | ![协议弹窗](screenshots/16-login-agree-dialog.png) |

| 扫码登录 | 注册指引 | 发现音乐（深色） |
| --- | --- | --- |
| ![扫码登录](screenshots/13-login-qr.png) | ![注册指引](screenshots/17-login-register.png) | ![发现音乐-深色](screenshots/16-discover-dark.png) |

---

## 功能

- **发现音乐**：每日推荐 30 首、热门推荐歌单、榜单（前 3 张带 3 首可点播预览）、编辑精选。
- **每日推荐**：按用户口味生成的 30 首日推，显示预计时长，可整列播放。
- **排行榜**：56 个酷狗榜单；前 16 个以卡片 + 曲目预览展示，其余收进“更多分类榜单”紧凑列表；支持加载更多。
- **私人漫游（FM）**：侧边栏“私人漫游”一键开始 / 换一批，蓝色渐变主视觉 + 旋转唱片动画，自动补齐专辑、时长、封面与 VIP 标记（`/api/fm` → `/personal/fm`），列表可直接点播。
- **搜索升级**：支持“单曲 / 歌单 / 歌手 / 专辑”四个 tab；顶部展示酷狗热搜与本地搜索历史（`localStorage`），歌手卡片进歌手页（头像、粉丝数、歌曲/专辑数、简介、热门歌曲加载更多），专辑卡片进专辑页（封面、发行时间、简介、播放整张专辑）。
- **沉浸播放页**：点底部封面、歌名或歌词按钮进入 `/player`，整窗切换为酷狗音乐风格的沉浸模式——当前封面高斯模糊铺满背景，左侧大封面 + 歌名/歌手/专辑 + 音质/试听/队列位置 chips + 添加到歌单/下一首播放，右侧大字号 KRC 逐字歌词（LRC 回退，点击任意一行跳转，滚动后 4.5 秒恢复居中）。
  - 顶栏：退出沉浸、**评论抽屉**（实时评论数、热门评论/加载更多/刷新）、添加到歌单、**更多菜单**（倍速 0.75x/1x/1.25x/1.5x/2x，定时关闭：不开启 / 播完当前 / 15 / 30 / 60 分钟，显示剩余 mm:ss）、全屏（Fullscreen API）、滑出播放队列抽屉。
  - 底部：半透明悬浮控制条（进度、播放模式、上一首/暂停/下一首、音质、静音、音量），自动适配窗口最小尺寸 1100×720。
  - `Esc` 按“更多菜单 → 评论抽屉 → 队列抽屉 → 退出全屏 → 返回上一页”顺序逐层关闭。
- **播放条 / 队列**：普通页面保留底部播放条；播放模式（列表循环 / 单曲循环 / 随机）、上一首/下一首、进度拖动、音量滑块、静音、队列弹层、下一首播放、添加到歌单。
- **登录 / 注册（酷狗概念版 UI）**：
  - 暗色舞台光束背景 + 品牌区“因乐相遇” + 右侧玻璃面板；首屏白底蓝波形 logo + “登录后体验更多”，三个白蓝胶囊按钮（手机号登录 / 扫码登录 / 注册新账号）；
  - 手机号登录：国家地区 中国大陆、+86 下划线输入、短信验证码 + 60 秒倒计时、多账号选择；
  - 扫码登录：2.2 秒轮询，处理过期 / 等待 / 已扫待确认 / 成功，白底二维码卡；
  - 注册：3 步官方注册指引 + 跳转酷狗官网（第三方接口不支持注册，不做假流程）；
  - 首次发送验证码 / 登录前弹出白底圆角协议确认框（“不同意 / 同意并继续”）；游客可直接“先逛逛”。
- **我的音乐**：登录后同步酷狗账号下的“我创建的歌单”与云端播放历史；未登录时只展示本机最近播放。
- **本机偏好**：浅色 / 深色 / 跟随系统三选、标准/高品/无损/蝰蛇四档音质、播放模式、音量、队列、**倍速**、本机播放历史都保存在本机 `localStorage`。
- **设置页**：主题卡片预览、音质选择、账号状态、每日 VIP 领取、退出登录、`/api/health` 服务状态、**云端更新**、快捷键说明、免责声明。
- **云端更新**：设置页“云端更新”卡片自动检查 GitHub Release 并与当前版本比较；支持 6 条线路：`自动选择高速代理`、`gh-proxy.com`、`ghfast.top`、`ghproxy.net`、`github.moeyy.xyz`、`直连 GitHub`。打开面板会并行测速（ms / 不可用），可手动切换线路；下载进度、速度、总大小实时显示，已下载过则秒完成，支持打开更新包所在文件夹。
- **快捷键**：`Space` 播放/暂停，`Ctrl+K` 聚焦搜索，`Ctrl+←/→` 上一首/下一首，`Esc` 逐层关闭抽屉/菜单/全屏/沉浸播放页，`F12` 开发者工具，`F5` 刷新。

---

## 快速开始

### 方式一：Windows 免安装包（推荐，打开即用）

1. 解压 `release/KugouLitePlayer-1.2.0-win-x64.zip`（或从 [GitHub Releases](https://github.com/dawgnation1986/kugou-lite-player/releases/latest) 下载）到任意目录（路径别带特殊符号即可）。
2. 双击 **`Kugou Lite Player.exe`**。
3. 程序会自动在 `127.0.0.1` 上挑一个空闲端口启动本地服务并加载界面；关闭窗口即退出并回收子进程。

> - 首次启动若 Windows SmartScreen 提示“未知发布者”，点“更多信息 → 仍要运行”（exe 未做代码签名）。
> - 登录态与数据保存在 `%APPDATA%\Kugou Lite Player\data`，服务日志在 `%APPDATA%\Kugou Lite Player\logs\server.log`。
> - 这个包在本项目的 Linux 构建环境里打包并校验了内部文件结构，未在真实 Windows 机器上实机运行；功能与源码版完全一致（源码版已在 Electron 45 中实际启动验证）。如遇到问题，日志文件在上一行路径。

### 方式二：源码一键启动（Windows，需要 Node.js 18+）

双击项目根目录的 **`start.bat`**。脚本会自动检查并补齐依赖、Electron 二进制、内置接口依赖和前端构建产物，然后启动桌面窗口。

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

## v1.2.0 界面截图

| 私人漫游 FM | 酷狗热搜 | 歌手页 |
| --- | --- | --- |
| ![私人漫游](screenshots/50-fm.png) | ![热搜](screenshots/51-search-hot.png) | ![歌手页](screenshots/53-artist.png) |

| 专辑页 | 沉浸播放页 · 评论抽屉 | 更多菜单 · 倍速/定时关闭 |
| --- | --- | --- |
| ![专辑页](screenshots/55-album.png) | ![评论](screenshots/56-player-comments.png) | ![更多](screenshots/57b-player-more-rate-sleep.png) |

| 设置 · 云端更新 | 搜索歌手 | 搜索专辑 |
| --- | --- | --- |
| ![云端更新](screenshots/58-settings-update.png) | ![搜索歌手](screenshots/52-search-singer.png) | ![搜索专辑](screenshots/54-search-album.png) |

### Electron 桌面端实测（v1.2.0，1440×900）

| Electron · 登录首屏 | Electron · 私人漫游 | Electron · 评论抽屉 |
| --- | --- | --- |
| ![Electron 登录](screenshots/61-electron-v12-login.png) | ![Electron 私人漫游](screenshots/62-electron-v12-fm.png) | ![Electron 评论](screenshots/63-electron-v12-comments.png) |

| Electron · 更多菜单（倍速/定时关闭） | Electron · 云端更新（实测测速） | Electron · 首页 |
| --- | --- | --- |
| ![Electron 更多](screenshots/64-electron-v12-more.png) | ![Electron 云端更新](screenshots/65-electron-v12-settings.png) | ![Electron 首页](screenshots/60-electron-v12-home.png) |

## 早期版本界面截图

| 每日推荐 | 排行榜 |
| --- | --- |
| ![每日推荐](screenshots/22-daily.png) | ![排行榜](screenshots/06-ranks.png) |

| 歌单详情 | 搜索 |
| --- | --- |
| ![歌单](screenshots/02-playlist.png) | ![搜索](screenshots/03-search.png) |

| 播放队列（沉浸页） | 设置 |
| --- | --- |
| ![队列](screenshots/41-immersive-queue.png) | ![设置](screenshots/11-settings-top.png) |

| 沉浸播放页（1100×720） | 空状态 |
| --- | --- |
| ![沉浸播放页 1100](screenshots/43-immersive-1100.png) | ![空状态](screenshots/42-immersive-empty.png) |

Electron 窗口内实测（v1.1.0，1380×880）：

![Electron 窗口](screenshots/30-electron-window.png)

![Electron 沉浸播放页](screenshots/44-electron-immersive.png)

![Electron 沉浸播放页队列抽屉](screenshots/46-electron-immersive-queue.png)

---

## 项目结构

```text
kugou-lite-player/
├─ electron/main.cjs           # Electron 主进程：单实例锁、选空闲端口、拉起本地服务、外链拦截、F12/F5
├─ server/
│  ├─ index.cjs                # Express 4 后端：/api/* 聚合、会话持久化、试听判断、子进程守护
│  └─ kugou-api/               # 内置 KuGouMusicApi v1.6.3（MIT，platform=lite）
├─ src/
│  ├─ api/index.ts             # 前端 API 封装
│  ├─ stores/                  # Pinia：user / player / ui / toast
│  ├─ views/                   # 14 个页面：发现、每日、私人漫游、歌单、榜单、榜单详情、搜索、歌手、专辑、我的歌单、最近播放、沉浸播放页、设置、登录
│  ├─ components/              # 侧边栏、顶栏、播放条、队列面板、曲目列表、歌单卡、榜单卡、封面、均衡器动画等
│  └─ styles/                  # tokens.css（Breeze 浅/深色变量）+ base.css
├─ scripts/afterPack.cjs       # 打包钩子：无 wine 环境下用 resedit 写入 exe 图标和版本信息
├─ build/icon.png|ico          # 应用图标
├─ screenshots/                # 实机走查截图（Chromium + Electron）
├─ start.bat / start.sh        # 源码一键启动
└─ release/                    # 打包输出
```

---

## 后端接口

前端只调用本地 Express 的 `/api/*`，不直接接触酷狗接口和登录 Cookie。Express 负责：

1. 用 `process.execPath`（打包后是 Electron exe 本身，`ELECTRON_RUN_AS_NODE=1`）启动 `server/kugou-api/app.js` 子进程，环境变量固定 `platform=lite`，带 GUID/DEV 设备信息，异常退出自动重启；
2. 把酷狗返回的复杂结构整理成前端好用的数据；
3. 把登录态写在服务端 `data/session.json`，浏览器端只拿到“是否已登录 / 昵称 / 是否 VIP”这类摘要。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 服务状态（`apiReady`、`apiVersion`、`platform`、`lastApiError`，v1.2.0 起带 `version`） |
| GET | `/api/session` | 当前登录摘要（不含 Cookie/Token） |
| GET | `/api/login/qr/new` | 生成登录二维码，返回 `key`、`url`、base64 `image` |
| GET | `/api/login/qr/check?key=` | 轮询扫码状态：`0` 过期 / `1` 等待 / `2` 已扫待确认 / `4` 成功 |
| POST | `/api/login/cellphone/send` | 发送手机验证码，body `{ mobile }` |
| POST | `/api/login/cellphone` | 手机号登录，body `{ mobile, code, userid? }` |
| POST | `/api/logout` | 退出登录并清空服务端会话 |
| GET | `/api/home` | 首页聚合：每日推荐、推荐歌单、前 3 个榜单（带 3 首预览）、编辑精选 |
| GET | `/api/ranks?preview=16` | 榜单列表；前 N 个（默认 16，最大 20）补 3 首可播放预览，其余只返回基础信息 |
| GET | `/api/ranks/:id?page=&pagesize=` | 榜单详情与曲目分页 |
| GET | `/api/playlists/:id?listid=&name=` | 歌单详情与曲目 |
| GET | `/api/search?keyword=&type=song\|special\|singer\|album&page=&pagesize=` | 搜索单曲 / 歌单 / 歌手 / 专辑 |
| GET | `/api/search/hot` | 酷狗热搜榜关键词 |
| GET | `/api/fm` | 私人漫游 FM（返回 `tracks[]`，已补齐专辑/封面/时长/mixId） |
| GET | `/api/comments/count?mixId=&hash=` | 歌曲评论数 |
| GET | `/api/comments?mixId=&page=&pagesize=` | 歌曲评论列表（昵称、头像、时间、点赞、IP 属地、回复数） |
| GET | `/api/artists/:id?page=&pagesize=` | 歌手详情 + 热门歌曲（`/artist/detail` + `/artist/audios`） |
| GET | `/api/albums/:id?page=&pagesize=` | 专辑详情 + 曲目（`/album` + `/album/songs`） |
| GET | `/api/lyric?hash=&name=&artist=` | 歌词（优先 KRC，回退 LRC） |
| GET | `/api/song/url?hash=&quality=&albumId=&mixId=` | 获取播放地址（按 128k → 高品 → 无损 → 蝰蛇 逐级降级） |
| GET | `/api/me/playlists` | 我创建的歌单（需登录） |
| GET | `/api/me/history` | 云端播放历史（需登录） |
| POST | `/api/me/play` | 上报播放记录，body `{ mxid }` |
| POST | `/api/me/playlists/tracks/add` | 添加歌曲到歌单，body `{ listid, track: { hash, name, albumId, mixId } }` |
| GET | `/api/me/vip` | 查询 VIP 状态 |
| POST | `/api/me/vip/claim` | 领取每日 VIP 时长 |
| GET | `/api/update/routes` | 云更新线路列表（当前版本、仓库、6 条线路） |
| GET | `/api/update/probe` | 并行测速所有线路（访问 `releases.atom`，返回 `ok` / `ms` / `error`） |
| GET | `/api/update/check?route=` | 检查 GitHub Release 最新版本（解析 atom，不依赖 api.github.com） |
| POST | `/api/update/download` | 后台下载更新包到 `data/updates/`，body `{ route, force? }` |
| GET | `/api/update/download/status` | 下载状态（状态、进度、速度、已下载/总大小、文件路径） |
| POST | `/api/update/open-folder` | 在系统文件管理器中定位更新包（win `explorer /select`、mac `open`、linux `xdg-open`） |
| ALL | `/api/kg/*` | 透传其他 KuGouMusicApi 接口（绕过浏览器跨域） |

实现细节：

- **试听判断**：酷狗对无版权/VIP 曲目会返回 `/p_0_xx/` 路径的试听流，后端据此标注 `trial`，前端显示“试听”标签；不调用匿名会弄崩 KuGouMusicApi 的 `/song/url/auth/merge`。
- **榜单预览缓存**：`/rank/audio?pagesize=3` 的结果按榜单 id 缓存 10 分钟，`/api/ranks?preview=16` 冷启动约 0.9 秒。
- **会话文件**：`data/session.json`（源码模式在项目 `data/`，安装版在 `%APPDATA%\Kugou Lite Player\data\`），保存酷狗登录态；换登录方式或退出会覆写/清空。
- **端口**：后端默认 `5088`（`PORT` 可改）；Electron 每次启动会挑一个空闲端口并传给后端。

登录后能同步的是**酷狗账号侧的数据**：我创建的歌单、收藏、云端播放历史（需要接口返回），以及每日推荐的口味。主题、音量、音质选择、播放队列、本机历史这类应用设置不会写回酷狗账号，仅存在本机 `localStorage`（`kg.settings.v1`、`kg.player.v1`、`kg.history.v1`）。

---

## 打包 Windows 包

```bash
# 国内网络建议带镜像环境变量
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ \
ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/ \
npm run dist:win
```

- 输出：`release/KugouLitePlayer-1.2.0-win-x64.zip`（约 152 MB，解压后约 358 MB）。
- 配置在 `package.json` 的 `build` 字段：`asar: false`（本地服务子进程需要读取真实文件）、只打包生产依赖 `express`、只带 `dist/`、`server/`、`electron/`、`build/icon.*`，排除接口仓库的 `docs/` 与 `.github/`。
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
- 不同网络环境各线路可用性差别很大，界面上会实时显示“xx ms”或“不可用”，可随时手动切换线路后重新检查/下载。

---

## 常见问题

- **界面白屏 / 启动后立即退出**：看 `%APPDATA%\Kugou Lite Player\logs\server.log`（开发模式直接打印在终端）；常见原因是端口被占用（Electron 会自动换端口，源码单独跑后端时固定 5088）或杀毒软件拦截了子进程。
- **封面、头像不显示**：酷狗图片走 CDN（`imge.kugou.com` 等）。如果本机网络对 HTTPS 做了代理替换证书，Electron 会拒绝加载图片，可检查系统时间/代理设置；正常家庭网络与 Windows 系统证书库下无需处理。
- **扫码登录过期**：登录页每 2.2 秒轮询，状态 `0` 时点“刷新二维码”即可。
- **登录后仍无法播放 VIP 歌**：接口层拿不到完整音源时会返回试听流并显示“试听”标签，本项目不做 VIP 破解。
- **换电脑后登录态没了**：会话保存在本机 `data/session.json`，不会跟随压缩包迁移，重新扫码即可。
- **多账号**：手机号登录返回多个候选账号时，登录页会列出昵称供选择。
- **云更新显示“仓库还没有发布 Release”**：确认仓库已发布 Release 且资产名包含 `KugouLitePlayer-<版本>-win-x64.zip`；也可以换一条下载线路再点“检查更新”。
- **某条线路显示“不可用”**：代表当前网络 6 秒内没连上该代理，属正常现象，换其他线路或直连即可。
- **如何升级**：设置 → 云端更新 → 下载更新包 → 打开所在文件夹 → 解压 zip → 退出旧版本后用新文件覆盖原程序目录（`data/` 目录可保留，不影响登录态和歌单）。

---

## 灵感、模板调研与致谢

本项目没有 fork 任何现成面板，界面与前后端代码都是重新写的，但选型和设计参考了这些开源项目：

- [MakcRe/KuGouMusicApi](https://github.com/MakcRe/KuGouMusicApi) — 内置的酷狗概念版 API（MIT），没有它就没有这套数据层。
- [MoeKoeMusic/MoeKoeMusic](https://github.com/MoeKoeMusic/MoeKoeMusic) — Electron + Vue 3 的酷狗第三方客户端，验证了 Electron 直连 KuGouMusicApi 的可行性（GPL-2.0）。
- [imsyy/SPlayer](https://github.com/imsyy/SPlayer) — 简洁的 Vue 3 播放器模板，借鉴了播放页与歌词排布思路（AGPL-3.0）。
- [hoowhoami/EchoMusic](https://github.com/hoowhoami/EchoMusic) — 桌面端简约三栏布局参考（GPL-3.0）。
- [XiangZi7/KM-Music-Player](https://github.com/XiangZi7/KM-Music-Player) — 侧边栏 + 队列交互参考（无 license，仅作设计调研，未拷贝代码）。

直接依赖：Vue、Vue Router、Pinia、Vite、Electron、Express（MIT）；Lucide 图标（ISC）；Inter 可变字体（OFL-1.1，`@fontsource-variable/inter` 本地打包，不联网）；KuGouMusicApi（MIT）。

## 免责声明与许可

- 本项目仅用于个人学习、前端与 Electron 技术研究，不提供任何音乐内容，也不绕过酷狗的 VIP/版权限制。
- 所有音乐、歌词、封面、账号数据均来自酷狗官方接口，版权归酷狗及各权利人所有；请勿用于商业分发。
- 请遵守酷狗音乐用户协议及当地法律法规；因使用产生的账号或法律风险由使用者自行承担。
- 本项目自身代码以 [MIT License](LICENSE) 开源。