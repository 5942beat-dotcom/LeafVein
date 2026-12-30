# 晨露 Morning Dew · macOS 适配（1.0.1-r3 非官方移植）

这是面向 Apple Silicon Mac 的 **晨露 Morning Dew 1.0.1**（Google Antigravity 桌面插件）完整适配方案，基于上游 [`agy-v1.0.1`](https://github.com/5942beat-dotcom/LeafVein/releases/tag/agy-v1.0.1)（`platform/agy` 分支）。仅供个人学习、办公与免费交流使用。无上游作者、Google 或游戏权利人背书。不修改 `/Applications/Antigravity.app` 内部文件，不破坏其 Google LLC 代码签名。

## 1.0.1-r3 更新（修复自定义背景下的立绘底部缺口与 AGY 2.43 概览选择器）

- **修复立绘左下角/底部矩形缺口**：Antigravity 对话滚动区底部自带一个 `48px` 高的底部渐隐遮罩（`linear-gradient(to top, var(--background), transparent)`），水平宽度会超出中间正文列并切入右侧立绘卡底部（在自定义浅色/彩色主题背景下表现为明显缺口）。`wallpaper.js` 现会自动识别这类无交互滚动渐隐层，将其左右边界收束至中间正文列，既完整保留消息区底部的柔和渐隐过渡，又彻底消除对左右装饰/立绘的遮挡（暂停或卸载晨露时自动还原）。
- **补齐 Antigravity 2.43.1 悬浮概览面板选择器**：`trackOverview()` 新增对 `[data-testid="overview-panel-host-sibling"]` 与 `[data-testid="overview-panel"]` 的识别，开启「概览避让」时可正常避让新版悬浮概览卡。

## 1.0.1-r2 更新（同步修复 macOS 音频与后台通知问题）

- **独立系统播放器（`/usr/bin/afplay`）**：任务完成与审批语音改为由 Sidecar 独立进程排队播报，彻底脱离 Electron 渲染器生命周期；切换对话、隐藏/最小化窗口、关闭面板或 Chromium 后台媒体节流不再截断或阻止语音。
- **改善 USB 音频设备兼容性**：安装与升级时使用 macOS 系统自带 `afconvert`（无需 FFmpeg）在本机将 11 条单声道 MP3 语音转换为 **48 kHz 双声道 16-bit PCM WAV**，并在开头预留 **650 毫秒静音**（结尾 250 毫秒），避免休眠中的 USB DAC / USB 耳机吞掉前几个音节；转换不可用时自动回退播放原 MP3。
- **修复后台任务完成偶发漏报**：Sidecar 开启提醒时以 1 秒周期驱动状态检测（不受 Chromium 后台定时器限频影响），并兼容「后台完成瞬间切回前台」的 2.5 秒状态衔接窗口；默认设置保持不变（任务提醒默认关闭，开启后默认仅后台、最小耗时 15 秒、音量 30%）。
- **支持旧版直接升级（`--upgrade`）**：已安装 `1.0.1` 的用户直接运行 `Install.command` 选 `0`（或执行 `python3 scripts/install.py --upgrade`）即可原位升级，自动备份旧插件、复用本机已导入影音素材（无需重新下载 118 MiB ZIP），完整保留个人设置与自定义 4K 壁纸。
- **新增隐私安全播报诊断日志**：位于 `~/.gemini/antigravity/sidecar_data/rhinelab-dew/opening/data/notification.log`（超过 32 KiB 自动轮转），仅记录 UTC 时间、事件类别、耗时、过滤原因、语音文件名、音量与 `afplay` 退出码，不记录对话正文、账号、路径或会话 ID。

本目录与 macOS 安装包**仅包含代码、编译脚本与原生 macOS 辅助程序，不含任何壁纸、开屏影片、游戏录音、合成语音或 Google 客户端**。安装时由用户在本机提供或按精确 SHA-256 拉取作者发布的官方 `agy-v1.0.1` 安装 ZIP 并在本地完成适配。

## 兼容范围与实机验证环境

| 项目 | 要求与验证情况 |
| --- | --- |
| **处理器 / 芯片** | **Apple Silicon（M1 / M2 / M3 / M4 / M5 及更新 M 系列，`arm64`）**。当前未提供 Intel（`x86_64`）预编译版本 |
| **最低系统版本** | **macOS 14.0 Sonoma**。`DewAudio` 与 `DewLocation.app` 的 Swift 编译目标（`-target arm64-apple-macos14.0`）与 `LSMinimumSystemVersion` 均为 `14.0`。macOS 13 及更早版本不支持 |
| **实机验证环境** | **MacBook Pro（`Mac17,2`），Apple M5（`arm64`），16 GB 统一内存，macOS `27.3.1`（Build `26C91`），Google Antigravity `2.43.1`，Node.js `v22.22.1` / `agy-node v24.22.0`，Python `3.14`，Swift `6.4.4`，Google `agy` CLI `1.6.5`**。仅此组合完成实机验证 |
| **其他系统版本** | macOS 14、15、26 及其他 27.x 版本列为目标兼容环境，尚未逐版实机测试 |
| **宿主客户端** | 已安装官方 Google Antigravity 桌面端（`/Applications/Antigravity.app`，基线版本 `2.43.1`，签名 `TeamIdentifier=EQHXZ8M8AV`）。仅安装 CLI 或网页端无法挂载工作区插件 |
| **运行依赖** | **Python 3.11+**（仅使用标准库，无需 `pip`）；**Node.js 22+**（自动优先检测 Antigravity 自带的 `~/Library/Application Support/Antigravity/bin/agy-node` 或 Homebrew `/opt/homebrew/bin/node`，无需额外安装即可运行）。从源码编译原生助手需 Xcode Command Line Tools（`swiftc`） |
| **可选额度查询** | 自动检测并严格校验 Google LLC 签名（`TeamIdentifier=EQHXZ8M8AV`）的本机 `/Applications/Gemini.app/Contents/Helpers/agy`、`/opt/homebrew/bin/agy`、`/usr/local/bin/agy` 或 `~/.gemini/antigravity/sidecar_data/rhinelab-dew/opening/data/usage-macos/agy`。未安装时不影响壁纸、开屏与提醒功能 |
| **签名与安全提示** | `DewAudio`、`DewLocation.app` 与 `Antigravity · 晨露.app` 采用本地临时签名（ad-hoc），未使用 Apple Developer ID 亦未经 Apple 公证。首次打开下载包可能触发 Gatekeeper 提示，建议审阅源码后运行 `bash agy/macos/build.sh` 本机编译，无需关闭系统安全防护 |

## 完整功能适配与差异说明

| 功能模块 | macOS 适配实现 | 实机验证状态 |
| --- | --- | --- |
| **三语开屏（6s / 14s × 中/日/英）+ 水波过渡** | 完整复用 6 支官方影片与渲染器 | ✅ 已验证 |
| **原生开屏音频兜底** | 原生 Swift `DewAudio`（`AVFoundation` + `AVAudioEngine`），完全兼容 Windows `DewAudio.exe` 的 3 字节同步管道协议与 1.8 秒看门狗 | ✅ 6 支音轨与看门狗已验证 |
| **加载页双环替换** | `loading.js` + macOS 原生字体栈 | ✅ 已验证（`native-logo`） |
| **4K 双色壁纸 + 布局编辑 + 1.0.1 概览浮窗避让 + 自定义 PNG 导入** | 完整保留 `1.0.1` 的 `wallpaper.js` 概览避让与离线工坊 `Studio-AGY.html` | ✅ 已验证 |
| **缪缪的悄悄话（中/日/英各 8 句）+ 前台计时** | 完整保留官方内嵌语音包与计时逻辑 | ✅ 已验证 |
| **任务完成 & 审批语音提醒（中配 3 句轮播）+ 免打扰** | 独立 macOS `/usr/bin/afplay` 队列播放 48 kHz 双声道 WAV（含 650 ms USB 唤醒静音），Sidecar 1s 周期防漏报 + `notification.log` 诊断日志 | ✅ 全部回归测试通过 |
| **实时剩余额度（Gemini + 3P 5h/每周）+ 输出速度** | `usage-macos.mjs` 使用 `codesign` 核验官方 `agy` CLI，经 `/bin/ps` 跟随宿主 `--proxy-server` 参数，无需 PowerShell | ✅ 实测读取到真实额度 |
| **日出日落自动外观 + 单次设备定位** | 原生 Swift `DewLocation.app`（AppKit 浅/深色弹窗 + CoreLocation，仅取整到 `0.1°`） | ⚠️ `--inspect` 通过，交互授权弹窗需用户首次实点确认 |
| **快捷键与字体体验** | `⌥ + ⇧ + D` 打开设置、`⌃ + ⌥ + L` 调整布局、`⌘ + Z` / `⌘ + ⇧ + Z` 撤销重做、`M` 静音、`Esc` 跳过；优先使用 `-apple-system`、`PingFang SC`、`SF Mono`、`Menlo` | ✅ 已验证 |

## 安装与使用

### 方式一：使用 macOS 安装包（`MorningDew-Mac-1.0.1-r3-arm64.zip`）

1. 解压 `MorningDew-Mac-1.0.1-r3-arm64.zip`，核对发布页提供的 `.sha256` 摘要。
2. 保存工作并按 `⌘ + Q` 完全退出 Antigravity。
3. 双击（或在终端运行）`Install.command`：
   - **已安装旧版 macOS 晨露**：直接选 `0`（或终端运行 `python3 scripts/install.py --upgrade`），复用现有影音素材并保留全部设置与自定义壁纸，无需重新下载官方 ZIP；
   - **首次安装**：可拖入已下载的官方 `MorningDew-1.0.1-Voice-win-x64.zip`（三语版）或 `MorningDew-1.0.1-win-x64.zip`（纯音效版），或按提示自动从官方 `agy-v1.0.1` 发布页下载。
   - 安装器将**严格校验官方 SHA-256**，拒绝任何不匹配或含符号链接的文件：
     - 三语版 `MorningDew-1.0.1-Voice-win-x64.zip`：`30f63ce517abc1012e8c6bbd49fd7127a898dc66d196bd95d1d8e996b8bc7f03`
     - 纯音效版 `MorningDew-1.0.1-win-x64.zip`：`8b6558823782fa4c68895797d0691fd3faf2fd974c77a0d0ec3e5bb1879c5c59`
4. 安装完成后，所有文件将落在：
   - 插件目录：`~/.gemini/config/plugins/rhinelab-dew/`
   - 配套工具与离线工坊：`~/.gemini/morning-dew-mac/`（含 `Start.command`、`Check.command`、`Uninstall.command`、`Restore.command`、`Studio-AGY.html`、`开屏预览.html`）
   - 图形启动器：`~/Applications/Antigravity · 晨露.app`（可拖到 Dock 固定）
5. 双击 `~/Applications/Antigravity · 晨露.app`（或运行 `~/.gemini/morning-dew-mac/Start.command`），阅读本机调试端口提示并确认启动。
6. 进入工作区后，确认「插件 → 已安装」中 **晨露 · 莱茵生命** 已启用，点击右下角双环或按 `⌥ + ⇧ + D` 打开设置。

### 方式二：从源码编译并安装

在 Apple Silicon Mac 上安装 Xcode Command Line Tools 后，于仓库根目录运行：

```sh
bash agy/macos/build.sh
python3 agy/macos/install.py /path/to/MorningDew-1.0.1-Voice-win-x64.zip
```

执行 `bash agy/macos/build.sh` 会在 `agy/macos/dist/` 生成：
- `MorningDew-Mac-1.0.1-r3-arm64.zip`（纯代码与原生助手安装包，不含版权素材）
- `MorningDew-Mac-1.0.1-r3-arm64.zip.sha256`

### 离线自动化测试

在仓库根目录运行（使用独立临时 `HOME`，不会改动你的正式插件与配置）：

```sh
python3 agy/macos/test_install.py /path/to/MorningDew-1.0.1-Voice-win-x64.zip
python3 agy/macos/test_notifications.py /path/to/MorningDew-1.0.1-Voice-win-x64.zip -v
```

## 本机调试端口与安全说明

- 为挂载双环加载页、开屏、壁纸与设置面板，`Antigravity · 晨露.app` 与 `Start.command` 仅在你明确同意后，为通过 Google LLC 签名校验的 `/Applications/Antigravity.app` 添加：
  `--remote-debugging-address=127.0.0.1 --remote-debugging-port=0`
- 端口随机分配且仅绑定本机回环地址，完全退出 Antigravity（`⌘ + Q`）后连接立即结束。
- **仅在可信的个人 Mac 上使用，切勿将调试端口转发到局域网或公网。**
- 个人设置、状态文件与导入的 4K 壁纸保存在 `~/.gemini/antigravity/sidecar_data/rhinelab-dew/opening/data/`，不上传聊天正文、令牌或定位坐标。

## 卸载与还原

1. 按 `⌘ + Q` 完全退出 Antigravity。
2. 运行 `~/.gemini/morning-dew-mac/Uninstall.command`，插件将被安全备份移至 `~/.gemini/morning-dew-backups/`，同时保留个人设置与自定义壁纸。
3. 如需恢复最近备份，运行 `~/.gemini/morning-dew-mac/Restore.command`。若需彻底删除启动器与工具目录，将 `~/Applications/Antigravity · 晨露.app` 与 `~/.gemini/morning-dew-mac/` 移至废纸篓即可。

## 许可与素材声明

Copyright © 2026 5942beat-dotcom and LeafVein contributors。本适配遵循仓库根目录的 [叶脉禁止有偿再分发许可 1.0](../../LICENSE)、[历史 MIT 许可](../../legal/leafvein-mit.txt) 以及 [第三方与素材声明](../../THIRD_PARTY_NOTICES.md)。

- 本目录与 macOS 安装包新增代码不得用于有偿分发、付费下载或付费捆绑；免费分享须保留版权声明、许可全文与修改说明。
- 《明日方舟》角色形象、立绘、标识、录音、影片与 AI 合成语音另有权利人，不随代码许可授权，亦不包含在源码仓库或 macOS 发行 ZIP 内。
- 本移植改动完全隔离在 `agy/macos/`，未修改 Windows x64 构建流程与安装包脚本。
