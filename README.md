# 概念播放器 · Kugou Lite

**v1.6.0** · 拿来就能用的酷狗概念版第三方桌面播放器：**Vue 3 + Vite + TypeScript + Pinia** 前端，**Electron** 桌面外壳，后端是 **Express** 代理并内置 [KuGouMusicApi](https://github.com/MakcRe/KuGouMusicApi)（`platform=lite`，即酷狗概念版接口，v1.4 起在本地服务进程内直接加载）。

界面走 KDE Breeze 的浅/深蓝灰路线：纯色分层、细边框、Lucide 线性图标、Inter + 系统字体，不做渐变霓虹和拟物玻璃。登录/注册页保留浅色双栏 + 三 tab（扫码 / 手机 / 注册指引）。

- GitHub 仓库：<https://github.com/dawgnation1986/kugou-lite-player>
- 最新版下载：<https://github.com/dawgnation1986/kugou-lite-player/releases/latest>
- v1.6.0 新版：`release/KugouLitePlayer-1.6.0-win-x64.zip`
- v1.5.0：`release/KugouLitePlayer-1.5.0-win-x64.zip`
- v1.4.1 修复包：`release/KugouLitePlayer-1.4.1-win-x64.zip`

![v1.4 设置 · 侧边栏分类与 7 段均衡器](screenshots/99-v14-settings-playback-eq.png)

![v1.4 本地音乐库](screenshots/105-v14-local-library.png)

| 歌单分组与操作菜单 | 设置 · 账号与 VIP 自动领取 | 设置 · 云端多线程更新 |
| --- | --- | --- |
| ![歌单菜单](screenshots/95-v14-sidebar-menu.png) | ![账号 VIP](screenshots/101-v14-settings-account-vip.png) | ![多线程更新](screenshots/103-v14-settings-update-threads.png) |

| 本地数据与 SQLite 账户 | 听歌统计 | 迷你播放器（Electron） |
| --- | --- | --- |
| ![本地数据](screenshots/102-v14-settings-local-db.png) | ![听歌统计](screenshots/107-v14-stats.png) | ![迷你播放器](screenshots/114-electron-v14-mini.png) |

| 超级沉浸模式 · 全屏粒子舞台 | 视觉控制台 |
| --- | --- |
| ![超级沉浸模式](screenshots/120-v16-super-immersive.png) | ![超级沉浸控制台](screenshots/121-v16-super-console.png) |

---

## v1.6.0 更新内容（超级沉浸模式）

以 Kugou Lite Player 自己的播放页、播放内核、账号/歌单/KRC 歌词为基准，新增全屏「超级沉浸模式」，不是换壳或改用其他播放器：

- **入口**：打开任意歌曲的沉浸播放页 `/player`，顶栏「更多」和全屏按钮之间点 **超级沉浸**（星星图标）进入；默认自动请求窗口全屏。
- **全屏粒子舞台**：Canvas 2D 绘制层深粒子、围绕歌词的椭圆星环和光斑，亮度/尺寸随真实音频能量与低频脉动；AnalyserNode 接在 EQ 链之后（`src/stores/player.ts` 的 `getAudioAnalyser()`），拿不到频谱或静音时自动用合成节拍兜底；鼠标移动带轻微视差。
- **电影镜头**：电影镜头（宽景 / 推进 / 侧移每 15 秒自动换机位）、环绕（缓慢呼吸旋转）、静止三种，舞台用 CSS 3D 变量驱动，不增加 WebGL 依赖。
- **3D 歌词舞台**：歌词字体改用内置 Noto Serif SC 700（思源宋体，随构建打包，不联网加载字体）；当前句大字在中央，前后句按距离透视缩小/后移/模糊，背后有一层模糊回声字；KRC 逐字高亮与播放时钟保持同步。
- **3D 歌单架**：窗口内 ±4 张当前队列封面按透视排开，当前曲目居中抬起；支持鼠标/触摸左右拖拽、滚轮浏览、点击任意封面直接切歌；窗口窄于 1180px 自动收起。
- **底部玻璃控制栏**：上一首 / 播放暂停 / 下一首、红心喜欢、播放模式、全屏切换、退出、进度条、时间与队列序号；顶部保留控制台与全屏按钮。
- **视觉控制台（按 `C` 或点顶栏右侧第一个按钮）**：镜头运动、粒子浓度（少量 / 适中 / 星海）、色彩氛围（封面取色 / 极光青 / 落日橙 / 紫夜）、3D 歌单架开关；修改即时生效并写入 `localStorage` 的 `kg.superImmersive.v1`，下次进入自动恢复。封面取色失败时按曲目 hash 回退到稳定的纯色氛围。
- **自动隐藏 UI**：无操作 3.8 秒后顶栏、控制台按钮、歌单架和底栏淡出，只留歌词与粒子；移动鼠标或按任意控制键重新出现；控制台打开或拖拽歌单架时不会隐藏。
- **快捷键**：`Esc` 退出超级沉浸并恢复播放页（全屏时 Electron/Chromium 会先接管 Esc 退出全屏，再联动退出超级沉浸；非全屏时若控制台打开，先关控制台）；`C` 开关控制台，`F` 切换全屏，`←` / `→` 上一首/下一首，`Space` 播放/暂停（沿用 App 全局）；顶部“全屏”与 `F` 不会把超级沉浸整层关掉（`toggleFullscreen` 退出全屏时会立刻清掉自动全屏标记，避免 Electron 延迟发出的 `fullscreenchange` 误触发退出）。
- **其他**：红心喜欢直接复用现有喜欢接口（本地歌曲不支持时给出提示）；退出后自动清理 `overflow: hidden`、恢复播放页和全屏状态；`prefers-reduced-motion` 下关闭镜头漂移并降低粒子动效；新增构建期依赖 `@fontsource/noto-serif-sc@6.0.1`（放在 `devDependencies`，只把实际用到的字体子集打进 `dist/`，构建产物增加约 7MB，不把整个 67MB 字体包复制进运行时 `node_modules`）。

---

## v1.5.0 更新内容
- 以 v1.4.1 的界面与代码为基准，移植 LX Music 的播放器控制布局与图标集：
  - 沉浸播放页底栏改为 LX Music 风格：左侧一排小工具图标（定位歌词 / 评论 / 添加到歌单 / 均衡器 / 播放模式 / 音量），全宽进度条，右下角大号上一首、播放/暂停、下一首按钮；
  - 底部播放条、迷你播放器、沉浸播放页的播放控制、播放模式、歌词/评论/歌单等图标换成 LX Music 图标；
  - 服务端同步合入 dfid 设备注册修复，避免 `dfid=undefined` 引起“本次请求需要验证”。

## v1.4.1 修复内容（Windows 白屏）

- 修复 Windows 实机打开 v1.4.0 后窗口标题正常但内容区整片空白的问题：v1.4.0 默认启用的 `in-process-gpu`、音频/网络进程合并会与部分 Windows 显卡/网络环境冲突，导致页面加载了但无法合成显示（或资源请求异常）。
- v1.4.1 默认恢复独立 GPU/网络进程，只保留低风险优化：KuGouMusicApi 并入本地服务进程（不再单开 Node 子进程）、`renderer-process-limit=1`、V8 堆上限 256MB、关闭后台翻译/媒体路由/组件更新等；Linux Xvfb 实测默认模式 Electron 4 个进程、working set 约 405 MB（v1.4.0 激进模式约 377 MB，v1.3 旧版 460~517 MB 且额外有两个 Node 子进程）。
- 原激进进程合并改为可选：设置环境变量 `KG_TURBO=1` 才启用（Linux 正常；Windows 部分显卡会白屏，不建议普通用户开）。`KG_COMPAT=1` 现在会直接关闭硬件加速，供个别显卡驱动异常时兜底。
- 新增渲染进程崩溃/无响应日志记录。
- v1.4.0 已存在的程序目录 `data` 可直接沿用，无需重新迁移。

## v1.4.0 更新内容

### 1. 降低内存占用

- **Chromium 进程合并（v1.4.1 起改为 `KG_TURBO=1` 可选，默认关闭）**：v1.4.0 默认启用 `in-process-gpu` 并合并音频/网络服务，在部分 Windows 机器上导致白屏；v1.4.1 默认恢复独立 GPU/网络进程，只在手动设置 `KG_TURBO=1` 时启用激进合并。
- **KuGouMusicApi 进程内加载**：v1.3 是「Electron 主进程 → server/index.cjs 子进程 → kugou-api/app.js 子进程」三层；v1.4 把 KuGouMusicApi 直接 `require` 进本地 Express 服务里启动（启动失败会自动回退独立子进程），常驻 Node 进程从 2 个减到 1 个，Linux 实测本地服务 RSS 从约 106 + 117 MB 降到约 40~50 MB（启动后）。
- **V8 / 后台服务限制**：`--max-old-space-size=256 --optimize-for-size`、`renderer-process-limit=1`、关闭翻译/媒体路由/优化提示/自动填充/后退缓存等后台特性与后台联网、组件更新。
- **实测参考（Linux Xvfb 无头环境）**：v1.4.1 默认模式 Electron 4 个进程（Browser/GPU/Network/Tab）、空闲 working set 约 405 MB；v1.4.0 激进模式约 377 MB（3 进程）；两者都把 KuGouMusicApi 合入本地服务（省掉约 100 MB 级 Node 子进程）。Windows 实机数值以任务管理器为准。

### 2. 数据目录迁出 C 盘 AppData

- 打包版统一存到 **`Kugou Lite Player.exe` 同级的 `data/`**：`session.json`（登录态）、`kugou-lite.db`（SQLite 本地库）、`desktop-settings.json`（托盘设置）、`logs/server.log`、`updates/`（更新包与解压暂存）。整个程序文件夹（含 `data/`）复制/备份即可搬走账号、设置和统计。
- 首次启动 v1.4 会自动从旧 `%APPDATA%\Kugou Lite Player\data` 迁移 `session.json`、旧 `kugou-lite.db`、旧桌面设置到新 `data/`，只复制不删除旧文件。
- 源码开发模式仍用项目根目录 `data/`；也可用环境变量 `KG_DATA_DIR` 自定义。
- 注意：请把程序放在有写入权限的目录（例如 `D:\KugouLitePlayer`），不要放 `C:\Program Files` 这类受保护目录；`data/` 已存在时不会被安装器覆盖（本项目是 zip 免安装，直接覆盖程序文件即可）。

### 3. SQLite 本地账户与本地数据

- 使用 Node 内置 `node:sqlite`（`DatabaseSync`，无原生编译依赖），数据库 `data/kugou-lite.db`，表：`accounts`、`settings`、`play_events`、`local_tracks`、`meta`。
- 登录成功、刷新会话时把账号资料摘要与完整会话 JSON 写入 `accounts`；`session.json` 丢失时可从 SQLite 当前账号恢复；退出登录只清空当前账号的会话 JSON，账号记录仍保留，可在 设置 → 本地数据 里移除（当前登录账号不可移除）。
- 界面设置（自动领 VIP、更新线程数、歌单折叠状态等）在写 `localStorage` 的同时镜像一份到 SQLite `settings` 表。
- 数据路径、数据库大小、各表行数、日志/更新目录、账户列表、内存占用都在 设置 → 本地数据 里直接可见。

### 4. 多线程更新器 + 自动解压安装

- 支持 **4 / 8 / 12 / 16 线程**（设置 → 云端更新选择，默认 8）：先发 `Range: bytes=0-0` 探测是否支持 206，再按线程切分 Range 分片并行下载到 `updates/.tmp-<时间>/chunk-N.part`，每个分片独立重试 4 次并从已收字节续传；全部完成后合并、校验总大小。
- **SHA-256 校验**：从 Release 说明自动提取 64 位校验值（也兼容直接粘贴哈希），下载完成后流式分块计算 SHA-256 并比对；不匹配报错并禁止自动安装。
- **自动解压**：Windows 10+ 用系统自带 `tar -xf`（bsdtar）解压到 `data/updates/staging/<版本号>/`，Linux 用 `unzip`，失败回退内存更省的 `AdmZip`；检查顶层 exe 与文件数，状态进入 `ready`。
- **一键重启安装（Windows 打包版）**：点「立即重启并安装」后主进程生成 `data/updates/apply-update.bat`，用 `powershell Wait-Process` 等主进程与本地服务 PID 退出，再 `robocopy /E /R:5 /W:1` 覆盖程序目录，清理 staging 与 zip，最后重新启动 exe 并自删脚本。浏览器访问或开发模式下只下载解压、不自动覆盖。
- 已下载的缓存包会重新校验并解压；解压失败可点「重试校验并解压」（`POST /api/update/prepare`）。
- **实测**：用 v1.3.0 Release 资产（158,521,132 bytes）在 Linux 开发环境以 8 线程直连下载，7 个分片先完成、1 个分片失败续传完成，合并后 SHA-256 与 Release 说明一致，自动解压出 1931 个文件并进入 `ready`。Windows 的 `apply-update.bat` 覆盖安装步骤只做了代码审查，未在真实 Windows 机器点过。

### 5. 设置页改成侧边栏分类

- 左侧 7 个分类：**外观 / 播放与音效 / 账号与 VIP / 托盘与后台 / 本地数据 / 云端更新 / 系统与关于**，右侧只显示当前分类，不再长滚动；当前分类写入 `?tab=`，可从托盘/登录页直接跳 `settings?tab=account`。

### 6. 歌单折叠与歌单管理

- 侧边栏把歌单分为「我创建的歌单」「我收藏的歌单」两组，标题可折叠（状态持久化到设置与 SQLite），并显示数量。
- 每个歌单悬浮出现 `更多` 按钮，也支持右键菜单：**播放全部 / 查看歌单 / 复制歌单名 / 重命名（仅自建）/ 删除歌单（自建）或取消收藏（收藏歌单）**；重命名和删除都有自定义确认弹窗和失败提示。
- 后端新增 `POST /api/me/playlists/rename`（调 `/playlist/update`）、`POST /api/me/playlists/delete`（自建调 `/playlist/del`，收藏调 `/playlist/del/own`）、`POST /api/me/playlists/tracks/remove`（`/playlist/tracks/del`）；「我喜欢」禁止改名、删除。

### 7. 每日概念版 VIP 自动领取

- 设置 → 账号与 VIP 新增「启动时自动领取每日概念版 VIP」开关（默认开启）。登录后启动应用/刷新会话时自动调用领取接口，按 **酷狗 UID + 北京时间日期** 去重（`localStorage` 的 `kg.vipAutoClaim.v1`），一天只调用一次。
- 成功后弹 toast「已自动领取今日概念版 VIP」，卡片上显示今日已自动领取的时间；失败则显示原因并提示手动点「领取今日概念 VIP」。手动领取按钮保留。

### 8. 新增 5 个功能

- **7 段均衡器**：60 / 150 / 400 / 1k / 2.4k / 6k / 12k Hz，±12 dB，预设：默认 / 流行 / 摇滚 / 古典 / 爵士 / 低音 / 人声 / 电子；开关、滑块实时生效并保存在 `kg.eq.v1`。音频统一走同源 `/api/audio/proxy`（只允许酷狗/CDN 域名，透传 Range 206，客户端断开即中止上游），经 `MediaElementSource → 7 个 peaking BiquadFilter → 输出`（本机曲目同样走 `/api/local/stream/:id`）。
- **本地音乐库**：`/local` 页面选择文件夹扫描（也支持输入绝对路径），递归最多 8 层 / 6000 首，支持 MP3 / FLAC / WAV / M4A / AAC / OGG / OPUS；自动解析标签与时长（MP3 ID3v2 标题/歌手/专辑 + Xing/CBR 时长，FLAC STREAMINFO + Vorbis Comment，WAV fmt/data，M4A mvhd/ilst，OGG/OPUS 最近页 granule），解析不了时按「歌手 - 歌名」文件名回退。曲库写入 SQLite `local_tracks`，支持播放全部、单曲播放、从曲库移除（**不删硬盘文件**）。本地曲目不写酷狗红心、不加酷狗歌单、不加载在线歌词/评论/歌手页，播放会进入听歌统计。
- **听歌统计**：`/stats` 页面，记录播放事件到 `play_events`（每 5 秒累计收听秒数，15 秒及暂停/切歌/关闭页面上报，`MAX` 更新）。展示累计播放/时长、今日、近 7 天柱状图、最常听歌手、最常听歌曲、最近播放记录，可清空统计。只统计本机，不上传。
- **迷你播放器**：`/mini` 独立紧凑界面（模糊封面背景、大封面、进度条、上一首/播放/下一首、喜欢、播放模式、返回主窗口）。Electron 下进入时窗口缩到 380×560、置顶、不可缩放，退出恢复原窗口位置与大小（已处理最大化状态）；底部播放条新增迷你播放器按钮，托盘菜单也新增「迷你播放器 / 返回主窗口」；浏览器访问也能作为紧凑页面使用。
- **全局媒体键**：Electron 主进程用 `globalShortcut` 注册 `MediaPlayPause → 播放/暂停`、`MediaNextTrack → 下一首`、`MediaPreviousTrack → 上一首`、`MediaStop → 播放/暂停`，经托盘命令通道下发给播放器；应用退出时 `unregisterAll()`。Linux Xvfb 用 `xdotool key XF86AudioPlay` 实测可切换播放/暂停，Windows 键盘媒体键未实机测试。

---

## 功能清单（v1.4 完整）

- **发现音乐 / 每日推荐 / 私人漫游 / 场景电台 / 排行榜 / 搜索**：与 v1.3 一致（9 个场景电台入口、FM 漫游、56 个榜单、单曲/歌单/歌手/专辑搜索与详情页）。
- **沉浸播放页 `/player`**：模糊封面背景、KRC 逐字歌词、评论抽屉、喜欢 + 收藏数、添加到歌单、倍速 0.75x~2x、定时关闭、全屏、**超级沉浸模式**（全屏粒子舞台 + 3D 歌词 + 3D 歌单架 + 视觉控制台，v1.6.0）、队列、歌手/专辑跳转、复制歌曲信息；本地曲目自动隐藏在线歌词/评论/歌手链接。
- **底部播放条**：进度、播放模式、上一首/播放/下一首、音质切换、喜欢 + 收藏数、沉浸页、**迷你播放器**、队列、静音与音量。
- **侧边栏**：新增「本地音乐」「听歌统计」入口；歌单分组折叠 + 重命名/删除/取消收藏/播放全部；底部账号卡片、设置、主题切换。
- **设置页（侧边栏分类）**：外观主题、音质四档、7 段 EQ、账号与 VIP（手动/自动领取、退出登录）、托盘与后台（关闭最小化到托盘、立即隐藏）、本地数据（SQLite 路径/大小/表计数/账户/内存进程列表）、云端更新（线路测速、线程数、分片进度、SHA-256、自动解压、重启安装、重试解压、打开文件夹）、系统与关于（服务状态、快捷键、免责声明）。
- **登录 / 注册**：扫码（2.2 秒轮询）、手机号 + 验证码 + 多账号、注册 3 步官方指引、协议确认、游客逛逛；登录态落盘 `session.json` + SQLite。
- **常驻后台 + 系统托盘**：关闭主窗口默认最小化托盘继续播放；托盘右键显示主窗口 / 当前歌曲 / 播放暂停 / 上下一首 / 喜欢 / 迷你播放器 / 关闭时最小化 / 退出。
- **快捷键**：`Space` 播放/暂停，`Ctrl+K` 聚焦搜索，`Ctrl+←/→` 上一首/下一首，`Esc` 逐层关闭，`F12` 开发者工具，`F5` 刷新，全局媒体播放/暂停/上一首/下一首/停止；超级沉浸内另有 `C` 控制台、`F` 全屏、`←/→` 切歌。

---

## 快速开始

### 方式一：Windows 免安装包（推荐）

1. 解压 `release/KugouLitePlayer-1.6.0-win-x64.zip`（或从 [GitHub Releases](https://github.com/dawgnation1986/kugou-lite-player/releases/latest) 下载）到一个**有写入权限的目录**，例如 `D:\KugouLitePlayer`（不要放 `C:\Program Files`）。
2. 双击 **`Kugou Lite Player.exe`**。程序自动在 `127.0.0.1` 选空闲端口启动本地服务并加载界面。
3. 数据全部在 exe 同级 `data/` 下；旧版 v1.3 首次启动会自动迁移旧 AppData 数据过来。
4. 关闭窗口默认最小化到托盘继续播放；彻底退出请右键托盘图标 →「退出概念播放器」，或在 设置 → 托盘与后台 关掉开关。

> 首次启动若 SmartScreen 提示「未知发布者」，点「更多信息 → 仍要运行」（exe 未代码签名）。
> 若遇到白屏/黑屏，先确认是 v1.4.1 或更新版本；仍异常时可在命令行用 `set KG_COMPAT=1` 后启动 exe（关闭硬件加速）并把 `data\logs\server.log` 发来。不建议普通用户设置 `KG_TURBO=1`。

### 方式二：源码一键启动（Windows，Node.js 18+，实际需要 Node 22+ 运行 SQLite 新后端）

双击项目根目录的 **`start.bat`**，脚本会检查依赖、Electron 二进制、内置接口依赖和前端构建产物后启动。Linux / macOS 用 `./start.sh`。

> 说明：v1.4 后端使用 `node:sqlite`，源码运行需要 Node 22.24+（或 Electron 45 自带 Node 24）；Windows 免安装包已内置 Electron 45，不需要装 Node。

### 方式三：手动开发

```bash
npm install
npm run setup:api
npm run server                   # 仅后端：http://127.0.0.1:5088
npm run dev                      # 仅前端 Vite（代理到 5088）
npm run build                    # 构建前端到 dist/
npm run app                      # Electron 桌面窗口
```

---

## v1.4.0 界面截图（v1.4.1 界面一致）

| 侧边栏歌单分组 | 折叠歌单分组 | 歌单右键/更多菜单 |
| --- | --- | --- |
| ![分组](screenshots/93-v14-sidebar-groups.png) | ![折叠](screenshots/94-v14-sidebar-collapsed.png) | ![菜单](screenshots/95-v14-sidebar-menu.png) |

| 重命名弹窗 | 取消收藏确认弹窗 | 设置 · 外观 |
| --- | --- | --- |
| ![重命名](screenshots/96-v14-rename-modal.png) | ![删除确认](screenshots/97-v14-delete-modal.png) | ![外观](screenshots/98-v14-settings-appearance.png) |

| 设置 · 播放与音效 / EQ | 设置 · EQ 开启并选摇滚 | 设置 · 账号与 VIP 自动领取 |
| --- | --- | --- |
| ![EQ](screenshots/99-v14-settings-playback-eq.png) | ![EQ 开启](screenshots/100-v14-settings-eq-on.png) | ![账号 VIP](screenshots/101-v14-settings-account-vip.png) |

| 设置 · 本地数据 | 设置 · 云端更新线程 | 设置 · 系统与关于 |
| --- | --- | --- |
| ![本地数据](screenshots/102-v14-settings-local-db.png) | ![云端更新](screenshots/103-v14-settings-update-threads.png) | ![系统与关于](screenshots/104-v14-settings-system.png) |

| 本地音乐库 | 本地音乐播放中 | 听歌统计 |
| --- | --- | --- |
| ![本地曲库](screenshots/105-v14-local-library.png) | ![本地播放](screenshots/106-v14-local-playing.png) | ![听歌统计](screenshots/107-v14-stats.png) |

| 浏览器迷你播放器页 | 沉浸页 · 真实搜索歌曲经代理播放 | Electron · 本地数据页 |
| --- | --- | --- |
| ![迷你页](screenshots/108-v14-mini-player.png) | ![播放页](screenshots/109-v14-player-eq-playing.png) | ![Electron 本地数据](screenshots/111-electron-v14-settings-local.png) |

| Electron · 首页 | Electron · 托盘与后台 | Electron · 本地播放 | Electron · 迷你小窗 |
| --- | --- | --- | --- |
| ![Electron 首页](screenshots/110-electron-v14-home.png) | ![托盘设置](screenshots/112-electron-v14-settings-desktop.png) | ![Electron 本地播放](screenshots/113-electron-v14-local-playing.png) | ![Electron 迷你](screenshots/114-electron-v14-mini.png) |

> 回归说明：v1.4 的浏览器回归用接口 mock 了登录态、个人资料、歌单列表/改名/删除、VIP 领取、更新检查，验证了自动领 VIP 只调用一次（UID+日期去重）、歌单折叠/重命名/菜单、设置 7 个分类、EQ 预设持久化、线程数切换、本地 SQLite 扫描/播放、统计、迷你页；真实酷狗接口验证了搜索、`/api/song/url`、`/api/audio/proxy` Range 206 与播放 6 秒以上（含 EQ 启用）。Electron 回归在 Linux Xvfb + openbox 下验证了数据目录、SQLite 本地数据页、内存读数、迷你窗口 380×560 缩放与恢复、全局媒体键切换播放/暂停。真实账号下的歌单改名/删除、Windows 自动覆盖安装脚本、Windows 实机内存占用没有实机验证。

---

## 项目结构

```text
kugou-lite-player/
├─ electron/
│  ├─ main.cjs                 # 主进程：内存 flags/KG_COMPAT、数据目录迁移、本地服务、托盘、迷你窗、全局媒体键、update:install bat
│  └─ preload.cjs              # contextBridge：托盘、桌面设置、选择文件夹、迷你模式、内存信息、安装更新
├─ server/
│  ├─ index.cjs                # Express 后端：API 聚合、会话/SQLite 同步、音频代理、本地曲库/统计、多线程更新/解压、进程内加载 KuGouMusicApi
│  ├─ db.cjs                   # node:sqlite 封装：accounts/settings/play_events/local_tracks/meta、音频标签与时长解析、流式 SHA-256
│  └─ kugou-api/               # KuGouMusicApi v1.6.3（MIT，platform=lite）+ 勋章/删除歌单模块
├─ src/
│  ├─ api/index.ts             # API 封装与类型
│  ├─ stores/                  # Pinia：user（会话/歌单/VIP 自动领取）、player（EQ/音频代理/统计上报）、ui（设置镜像 SQLite）、toast
│  ├─ views/                   # 发现、每日、漫游、电台、歌单、榜单、搜索、歌手、专辑、我的歌单、最近播放、沉浸页、个人中心、本地音乐、听歌统计、迷你播放器、设置、登录
│  ├─ components/              # 侧边栏（折叠/菜单/弹窗）、顶栏、播放条（迷你入口）、队列、曲目列表、弹窗等
│  └─ styles/                  # Breeze 浅/深色 tokens + base
├─ scripts/afterPack.cjs       # 打包后写 exe 图标/版本
├─ build/icon.png|ico
├─ screenshots/                # 走查截图（v1.4 新截图 93~114）
├─ start.bat / start.sh
└─ release/                    # 打包输出
```

---

## 后端接口（v1.4 新增 / 变化）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/local/accounts` | SQLite 本地账户列表、数据库信息、当前 UID、数据目录 |
| DELETE | `/api/local/accounts/:uid` | 移除本地账户记录（当前登录账号拒绝） |
| GET/POST | `/api/local/settings` | 读取 / 写入 SQLite `settings`（`{key, value}`） |
| GET | `/api/local/tracks` | 本地曲库列表与数据库信息 |
| POST | `/api/local/scan` | 扫描文件夹 `{folder, clean?}`，写入/更新本地曲库并解析标签时长 |
| DELETE | `/api/local/tracks/:id` | 从曲库移除记录（不删除文件） |
| GET | `/api/local/stream/:id` | 本地音频流，支持 Range 206 / 416 |
| GET | `/api/audio/proxy?url=` | 同源音频代理，只放行酷狗/CDN 域名，透传 Range/206，客户端断开即中止上游 |
| POST | `/api/stats/play` | 记录开始播放，body `{track}`，返回 `{id}` |
| POST | `/api/stats/listen` | 累加收听秒数 `{id, seconds}`（`MAX` 更新） |
| GET | `/api/stats/overview` | 累计/今日/近 7 天、Top 歌手/歌曲、最近播放、本地曲库数 |
| DELETE | `/api/stats` | 清空听歌统计 |
| POST | `/api/me/playlists/rename` | 歌单重命名 `{listid, name}`；「我喜欢」禁止 |
| POST | `/api/me/playlists/delete` | 删除歌单（type 0 自建 → `/playlist/del`；type 1 收藏 → `/playlist/del/own`）；「我喜欢」禁止 |
| POST | `/api/me/playlists/tracks/remove` | 从歌单移除歌曲 `{listid, fileId}` |
| POST | `/api/update/download` | body `{route, force?, threads?}`（4/8/12/16），后台多线程下载 → 合并 → SHA-256 → 自动解压 staging |
| GET | `/api/update/download/status` | 状态含 `phase`（probing/downloading/merging/verifying/extracting/ready/download-only）、`threads`、`chunks[]`、`sha256`、`expectedSha256`、`verified`、`staged`、`stagingDir`、`fileCount` |
| POST | `/api/update/prepare` | 对已下载包重试 SHA-256 校验并解压 |

其余 v1.3 接口（`/api/health`、`/api/session`、登录、首页、榜单、歌单、搜索、FM、电台、评论、歌手、专辑、歌词、歌曲 URL、收藏数、个人资料、我喜欢、VIP、`/api/kg/*` 透传等）保持不变。完整列表见源码 `server/index.cjs`。

实现细节：
- **进程内 KuGouMusicApi**：`launchApi()` 先设置 `PORT/HOST/platform=lite/KUGOU_API_GUID/KUGOU_API_DEV/KUGOU_API_QUIET` 后 `require('./kugou-api/server')` 调 `startService()` 并轮询端口；失败则回退到旧的 `spawn(app.js)` 守护模式（带自动重启）。
- **会话与 SQLite 双写**：`saveSessionNow()` 写 `data/session.json` 同时 `localDb.saveAccount(session)`；启动读不到 `session.json` 时从 SQLite 当前账号恢复；退出登录清空当前账号 `session_json`。
- **试听判断 / 榜单缓存 / 红心同步 / 勋章**：延续 v1.3 逻辑；本地曲目 (`source: 'local'`) 不参与酷狗红心、歌单、评论、歌词。

登录后能同步的是**酷狗账号侧的数据**：我创建的歌单、收藏歌单、红心「我喜欢」、云端播放历史，以及每日推荐的口味。主题、EQ、音量、音质、播放队列、本机历史、本地曲库、听歌统计、本地账户库、是否关闭到托盘只存在本机（`localStorage` / `data/kugou-lite.db` / `data/desktop-settings.json`），不写回酷狗账号。

---

## 常驻后台与托盘

- 默认开启「关闭主窗口时最小化到托盘」，状态在主进程 `data/desktop-settings.json` 与渲染进程 `localStorage` 双份同步。
- 托盘右键菜单动态显示当前歌曲、播放/暂停、上下一首、喜欢/取消喜欢、**迷你播放器 / 返回主窗口**、关闭时最小化、退出。
- `window.kgDesktop.updateTrayState` 上报 `hasTrack / playing / title / artist / liked / mini`；主进程用 `tray:command` 下发 `toggle-play / prev / next / toggle-like / show-window / toggle-mini`。
- 真正的退出路径：托盘「退出概念播放器」或在设置里关闭常驻后关闭主窗口；`will-quit` 注销全局媒体键、结束本地服务子进程。

---

## 打包 Windows 包

```bash
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ \
ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/ \
npx electron-builder --win zip --x64
```

- 输出：`release/KugouLitePlayer-1.4.1-win-x64.zip`（约 150 MB）。
- `package.json` 的 `build.files` 包含 `dist/**/*`、`server/index.cjs`、`server/db.cjs`、`server/kugou-api/**/*`、`electron/**/*`、`build/icon.*`、`package.json`；`asar: false`；`signAndEditExecutable: false`，由 `scripts/afterPack.cjs` 用 `resedit` 写 exe 图标和版本。
- exe 未代码签名，SmartScreen 提示属正常现象。

---

## 云更新说明

- 更新源固定为 `https://github.com/dawgnation1986/kugou-lite-player`（`KG_UPDATE_REPO` 可覆盖），无需在客户端填 Token。
- 线路：`auto` 智能选择（并行测速自动挑最快）、`ghproxy`（gh-proxy.com）、`ghfast`（ghfast.top）、`ghproxy-net`（ghproxy.net）、`moeyy`（github.moeyy.xyz）、`direct` 直连 GitHub；测速访问 `releases.atom`，6 秒超时。
- 下载命名固定 `KugouLitePlayer-<version>-win-x64.zip`，存在 `data/updates/`，临时分片在 `data/updates/.tmp-<时间>/chunk-N.part`。
- **Release 说明请包含 64 位 SHA-256**（例如 `SHA-256: <64位hex>`），更新器会自动解析并在下载完成后强制校验；说明里没有校验值时仍会计算并显示 SHA-256，但标记 `verified: false`（不阻止解压，页面会提示 Release 未附校验值）。
- 状态流转：`probing → downloading → merging → verifying → extracting → ready`；不支持 Range 的线路自动回退单线程（最多 3 次重试），解压失败进 `download-only` 可点重试。

---

## 常见问题

- **界面白屏 / 启动失败**：先升级到 v1.4.1（移除了默认的 `in-process-gpu`/进程合并）；再看程序目录 `data/logs/server.log`。常见原因：放在了无写入权限的目录、端口被占用、杀毒软件拦截本地回环服务。仍白屏可把程序移到 D 盘普通目录或以 `KG_COMPAT=1` 启动（关闭硬件加速）。
- **内存怎么还比较高**：Electron 本身有 Chromium 基础开销，v1.4.1 已把 KuGouMusicApi 合入本地服务并限制 V8 堆；默认不合并 GPU 进程是为避免 Windows 白屏。如果打开开发者工具、切换很多页面或加载大量封面，任务管理器数字会上升，属正常。设置 → 本地数据 里能直接看到各 Electron 进程的内存。
- **迷你播放器窗口太小想放大**：点迷你窗右上角「返回主窗口」会恢复进入前的窗口大小和位置；也可以在托盘菜单里切换。
- **全局媒体键无效**：可能被其他播放器/驱动占用；日志 `data/logs/server.log` 会写 `[electron] 全局媒体键注册失败（可能被其他程序占用）: MediaPlayPause`，换一个播放器释放快捷键或重启应用即可。
- **本地扫描不到歌**：只扫描 MP3 / FLAC / WAV / M4A / AAC / OGG / OPUS，单个文件小于 30KB 会跳过；隐藏文件、`node_modules`、回收站目录跳过；最多 6000 首、8 层目录。扫描不到请确认选的是文件夹而不是单个文件。
- **本地歌曲没歌词/评论/红心**：本地曲目只在本机播放与统计，不参与酷狗在线接口。
- **自动领 VIP 失败**：酷狗限制一天一次或账号风控时会返回失败原因；第二天北京时间 0 点后或手动点「领取今日概念 VIP」再试。
- **更新下载慢 / 卡在某个分片**：更新器按线程切分并自动续传，个别分片慢可等它重试完成，或换线路后点「重新下载」；线程数越高在代理限速单连接时越能吃到多连接带宽，但也会更吃 CPU/内存。
- **点「立即重启并安装」没反应**：只在 Windows 打包版且从 Release 下载/解压完成（phase=ready）时可用；开发模式和浏览器只解压不覆盖，需手动复制 `data/updates/staging/<版本>/` 覆盖程序文件。
- **换电脑/重装怎么保留数据**：复制整个程序目录（含 `data/`）即可；只复制 `data/` 放到新版 exe 同级目录也可以。登录态在 `data/session.json`，本地账户在 `data/kugou-lite.db`，不要把它们放回 `%APPDATA%`。
- **如何升级**：设置 → 云端更新 → 检查更新 → 选线程数 → 下载更新包（自动校验解压）→ 立即重启并安装；或手动退出旧版后解压新版覆盖程序目录（保留 `data/`）。
- **登录后仍无法播放 VIP 歌**：接口层拿不到完整音源时返回试听流并显示「试听」标签，本项目不做 VIP 破解。

---

## 历史版本

- **v1.3.0**：多选歌单/新建歌单、红心同步 + 收藏数、场景电台 9 入口、个人中心（VIP/等级/勋章）、常驻后台托盘、登录注册 UI 还原。旧包保留在 `release/KugouLitePlayer-1.3.0-win-x64.zip`；旧截图 70~92 仍在 `screenshots/`。
- **v1.2.0 及更早**：沉浸播放页、评论抽屉、歌手/专辑页、倍速/定时、私人漫游、云更新线路测速等（截图 50~58 等）。

---

## 免责声明

本项目是第三方开源客户端，与酷狗音乐、酷狗概念版官方无关，仅用于学习研究和个人非商业使用；不提供或破解 VIP 音源，音乐、歌词、封面、勋章图标等版权归酷狗及各权利人所有。登录凭证只保存在本机 `data/session.json` 和 `data/kugou-lite.db`，不会上传到任何第三方服务器。
