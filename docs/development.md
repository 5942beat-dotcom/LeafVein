[叶脉首页](../README.md)　/　开发说明

# 从源码运行叶脉

源码默认使用原创银杏图案，Git 仓库不包含《晨露》的视频文件。想体验缪尔赛思成品和两段开屏，可以直接下载 [Windows 同人发行包](https://github.com/5942beat-dotcom/LeafVein/releases/tag/v0.4.3)。运行桌面模式前请阅读[安全说明](../SECURITY.md)。

## 构建离线工坊

在仓库根目录执行以下命令。需要 Node.js 22.4 或更新版本，无需安装 npm 包。

```powershell
node tools/studio.mjs dist
```

用 Edge 或 Chrome 打开 `dist/Studio.html`。单文件已包含排版逻辑、样式和声明，可以离线使用。要在工坊中载入同人版固定预设，可在输出目录后依次传入对应发行包中的暖白、石墨 PNG 路径。工坊可预览双环动效和布局，构建时不会把开屏视频嵌入 HTML。

## 验证原版工作区启动

0.4.3 的三语版和纯音效版使用相同的启动流程。构建 Windows 包需要 x64 环境、PowerShell 7.2+、Windows SDK 的 Windows.winmd 和 .NET Framework 4.8。使用下方两版的构建参数加上 `-OneClick`，分别指定空输出目录。外层 EXE 校验并展开内嵌 ZIP，解压版 `Start.cmd` 启动目录中的 `LeafVein.exe`，两条路径都会先核验随包文件。未构建的源码目录保留原脚本入口。

- 普通启动沿用 Windows PowerShell 欢迎窗、启动设置和独立窗口选项。只有系统明确报告脚本策略限制时，才提示使用编译的原版工作区入口。这次启动不保存启动选择、不创建快捷方式、不查额度。
- 只有创建进程明确失败且没有收到子进程或本次状态时，`EPERM` 或 `EACCES` 才允许尝试一次已启用的 `chatgpt-desktop.exe`。验证当前用户的商店注册、签名、应用执行别名、子进程归属和包身份后才确认管道。工作区未响应、登录未完成或别名不可用都不会再次启动，也不会切换到独立窗口。
- 重新打开时核对窗口与助手的身份，等待同一请求的确认。短暂的状态文件占用可重试，持续占用时不报告成功，不断开已有连接。`workspace-v1/errors.log` 记录阶段和短码，`uv` 是运行库错误号。
- 按[Windows 包标识规则](https://learn.microsoft.com/en-us/windows/apps/desktop/modernize/package-identity-overview)比较包名和包系列名，忽略大小写，严格核对应用 ID、签名及入口。普通启动若无法验证额度组件，仅跳过查询。兼容启动始终跳过额度。
- `tests/store-identity.test.ps1` 用模拟的注册信息编译并测试实际的 `WorkspaceStore.cs`，覆盖身份不符、访问被拒及其他读取异常。加 `-CheckStore` 运行 `tests/workspace-entry.test.ps1` 可只读核对本机客户端和已启用的别名。两项测试都不会打开 ChatGPT。
- 运行 `node --test tests/workspace-*.test.mjs`。分别用 Windows PowerShell x64 运行 `tests/launcher.test.ps1 -Exe <外层 EXE>` 和 `tests/workspace-entry.test.ps1 -Exe <EXE>`。后者加 `-CheckStore` 只读核对本机注册及别名，不启动 ChatGPT。Windows 10 22H2 仍需实机验证首次打开、双环设置、再次打开和托盘唤回。

## 运行桌面版

需要 Windows x64、[兼容的商店应用](guide.md#开始之前)和带 OpenJS 官方签名的 Node.js。确认 `node.exe` 在 PATH 中。先保存任务，从 ChatGPT 原生托盘退出已有客户端，再运行 `.\Start.cmd`。

标准版 `Start.cmd`、一键版 EXE 和桌面快捷方式统一进入 `Open`。首次启动及旧版已有额度偏好但尚未选择模式时，都应显示模式选择。`Settings.cmd` 用于切换启动模式和修改额度授权。模式记录位于 `%LOCALAPPDATA%\LeafVein\launch-mode-v1.txt`。

| 模式 | 客户端资料与连接 | 恢复和退出 |
| --- | --- | --- |
| 原版工作区（推荐） | 核验官方客户端签名，使用默认资料和父子进程专用管道，不开放调试端口。助手目录为 `%LOCALAPPDATA%\LeafVein\workspace-v1` | `Restore.cmd` 暂停主题并保留客户端，同一份叶脉再次 `Open` 恢复主题。完整退出使用 ChatGPT 原生托盘 |
| 独立窗口 | 使用 `%LOCALAPPDATA%\LeafVein\profile` 和 `127.0.0.1:9437` | 通过「叶脉 · 独立窗口」托盘唤回或退出。`Restore.cmd` 保留独立实例与端口核验及强制结束前的二次确认 |

两种模式均不主动与其他主实例并开。已有原生进程不接管、不强制关闭，同一份叶脉再次 `Open` 可唤回对应窗口。登录由官方客户端处理，叶脉不读取或复制登录身份。独立资料可能要求重新登录，旧工作区未必可用，两套资料之间不承诺云端对话自动迁回。

| 目录 | 可以从哪里入手 |
| --- | --- |
| `studio/` | 布局规则、窗口控件、工坊画布、PNG 布局参数与静态主题导出 |
| `engine/` | Windows 启动模式选择、工作区管道与独立实例校验、托盘、壁纸适配及可选额度读取 |
| `themes/` | 默认壁纸、浅深两版样式和 Codex 配色 |
| `tools/` | 单文件工坊和 Windows 发行包构建脚本 |

## 验证改动

```powershell
node --test tests/*.test.mjs
node engine/scripts/injector.mjs --self-test --port 9437
powershell.exe -NoProfile -NonInteractive -File tests/listeners.test.ps1
powershell.exe -NoProfile -NonInteractive -File tests/tool-roots.test.ps1
powershell.exe -NoProfile -NonInteractive -STA -File tests/welcome.test.ps1
powershell.exe -NoProfile -NonInteractive -STA -File tests/instances.test.ps1
powershell.exe -NoProfile -NonInteractive -STA -File tests/startup-mode.test.ps1
powershell.exe -NoProfile -NonInteractive -STA -File tests/store-identity.test.ps1
powershell.exe -NoProfile -NonInteractive -STA -File tests/shortcuts.test.ps1
powershell.exe -NoProfile -NonInteractive -STA -File tests/shell.test.ps1
powershell.exe -NoProfile -NonInteractive -STA -File engine/ShortcutDialog.ps1 -Inspect
```

首启测试在屏幕外核对确认、取消和两项可选设置。兼容性回归还应覆盖首次选择、仅有旧额度记录时重新询问、保存模式后复用及通过 `Settings.cmd` 切换。快捷方式测试只操作临时目录，实际调用 Windows Shell 打开一个写入标记的测试脚本。最后一条命令只统计本机可新建、替换、还原、移除及受保护的入口，不列出私人路径。

`tests/shell.test.ps1` 在屏幕外创建独立的测试窗口，检查任务栏应用标识、客户端自有的关窗行为、原实例唤回与退出确认。`tests/watch-exit.test.mjs` 使用临时回环端口，检查无页面、重试和查询过程中原连接关闭时的助手退出。两项测试都不操作真实聊天。任务栏应用标识只在独立窗口缺少标识时补充。原版工作区沿用原生托盘，独立窗口应为同一实例只创建一个「叶脉 · 独立窗口」托盘入口。

源码模式下可先运行 `./tools/build-tray.ps1 -Output (Join-Path $PWD 'engine/LeafVein.Tray.exe')`。输出位置必须为空。两个发行包都会自动构建托盘。用 `powershell.exe -NoProfile -NonInteractive -STA -File tests/tray.test.ps1 -Exe <托盘程序路径>` 可以离线验证实例归属和菜单调用。`tests/startup-mode.test.ps1` 用临时目录和模拟进程测试两种启动方式及失效拒绝，不会打开客户端。

### 启动兼容性核验

上述离线测试和端口 `9437` 的自检不能代替两种模式的实机核验。以下项目需在目标客户端上分别检查，记录所用构建和客户端版本。

- 分别通过 `Start.cmd`、一键版 EXE 和桌面快捷方式启动，核对模式选择、取消、复用和切换。保留旧版独立资料，检查升级后重新选择及切回旧版的路径。
- 在原版自行运行时尝试启动叶脉，检查不会接管、强关或另开主实例。再检查同一份叶脉重复 `Open` 能否唤回，且不会重复创建托盘入口。
- 原版工作区检查默认资料、父子进程管道和无调试端口。运行 `Restore.cmd` 后检查主题暂停且客户端保留，再次启动检查主题恢复，最后从 ChatGPT 原生托盘完整退出。
- 独立窗口检查资料目录、回环端口归属、托盘唤回和退出选项。检查 `Restore.cmd` 取消时保留实例，确认恢复后核对实例退出与端口释放。仅在没有未保存任务的测试环境验证强制结束。
- 分别观察客户端实际提供的工作区、关窗行为、原生托盘和系统通知。登录状态及云端同步结果由客户端和账号决定，不以跨模式自动迁移作为验收条件。

检查旧对话时，选一份能在原版入口读到的本地测试文件，记录客户端版本、工作区类型及只读核对结果。保存任务并从原生托盘完整退出后，再用叶脉的原版工作区复查同一对话。分别记录工作区断连、转云端、已有写入者提示和 Windows 程序包标识警告。窗口的任务栏标识、签名文件所属的安装包、运行进程的包身份和本地工作区访问结果需要分别核实。不要收集真实执行器标识、对话内容或用户目录。

### 离线页面与布局验证

已安装 Python、Playwright 及其 Chromium 浏览器时，可以对刚生成的工坊运行离线测试。

```powershell
python tests/studio.py dist/Studio.html
python tests/layout.py dist/Studio.html
python tests/navigation.py
python tests/motion.py
python tests/appearance.py
python tests/reasoning.py
python tests/appearance_menu.py
python tests/appearance_sync.py
python tests/meters.py
powershell.exe -NoProfile -NonInteractive -STA -File tests/location.test.ps1
```

前两项测试会在浏览器中导出文件、校验主题包、保存并重新打开工程。第三项在离线样页中切换缓存对话、延迟挂载消息区、开关右侧预览，并检查后台页面变宽或变窄后重新显示的布局。第四项用模拟侧栏检查切换反馈、分屏边界、试播、偏好兼容、专注模式和系统减少动态效果。从 navigation.py 到 meters.py 均可在脚本名后传入同版本的解压目录。定位测试用 `-Root` 指定解压目录。它检查 Windows 界面，用模拟许可和坐标验证状态变化，不获取真实位置。测试使用临时目录和示例数据。要验证真实客户端中的布局，还需在原版工作区和独立窗口分别检查宽窄窗口、浅深外观、额度开关、保存与退出。

`tests/appearance.py` 比对浏览器实际载入的两张 4K 壁纸与原文件，切换系统及应用外观，验证输入框、工具界面和旧版导入布局。「添加」菜单挂在输入区、上方容器或独立浮层时，外框与滚动列表都应遮住对话。覆盖有无列表角色、首次绘制、滚动和系统强制配色。浮动问题卡、审批卡和连接提示应遮住背后的消息，嵌入式卡片不额外着色。拖入文件、文字选取、浮动导航及加载提示保留客户端原有底色。常规聊天背景仍然透明。`tests/tool-roots.test.ps1` 在测试进程内模拟临时目录缺失、重复路径和网络路径，并检查桌面页面筛选。

`tests/appearance_sync.py` 用模拟设置服务检查默认关闭、明暗和日出日落联动、关闭还原、写入失败及用户在原生设置里的改动。同步使用桌面客户端内部的单项设置接口。客户端更新后，需核对当前版本的入口、设置服务和 `appearanceTheme` 取值，分别测原生浅色、深色和跟随系统。模拟测试无法证明真实客户端支持同步。接口不可用时应提示用户手动调整，关闭同步后不得继续写入。

`python tests/meters.py` 在断网样页中用模拟时钟验证四种开关组合、切换会话、流式估算、分段计数、权限与窄栏布局。第二个可选参数是截图目录。`tests/speed.test.mjs` 校验时间窗口和计数重置，`tests/usage.test.mjs` 校验关闭额度后不触发新的查询。实际客户端是否转发事件要在当前版本核对。

桌面版把双环、立绘、阅读底色和数据放在同一个 `#leafvein-print` 背景层，按对话栏的可用宽度裁切。切回保留的页面时，先复用该消息区上次测得的位置，再由 `ResizeObserver` 在绘制前校正。位置和透明度变量只写入背景层。

客户端还会在聊天区背后单独绘制一层底色。叶脉仅在背景层存在时让当前页面的这层底色透明。`navigation.py` 分别隐藏双环、立绘和额度，对比前后截图，检查各自的可见区域。实机验证时请查看新聊天和已有对话两侧，确认右侧预览未受影响，退出主题后原底色恢复。只核对尺寸和透明度无法发现遮挡。

外观测试使用离线页面和模拟时钟。`tests/appearance_menu.py` 检查手动覆盖、原生外观恢复、离线选址、跨日照边界、休眠唤醒和清除设置。`tests/solar.test.mjs` 用[日本国立天文台的东京日出日落表](https://eco.mtk.nao.ac.jp/koyomi/dni/2026/s1306.html)核对四季样本，并验证极昼、极夜、夏令时和跨日期线的表现。

定位许可由前台的 `engine/LocationDialog.ps1` 处理。页面只可发起请求或取消等待。Windows 授权与定位结果在测试中由固定样本模拟，`tests/location.test.ps1` 用本地文件夹验证 WinRT 异步调用，不申请真实定位。另用 `tests/location.test.mjs` 验证请求来源、并发、拒绝、断开与结果范围。手动验证真实定位时，由使用者自行点击许可并核对结果。

## 构建 Windows 包

0.4.3 在同一个 [Release](https://github.com/5942beat-dotcom/LeafVein/releases/tag/v0.4.3) 提供三语版和纯音效版。首次使用默认浅色，可在外观设置中选择深色、跟随 Codex 或日出日落。保留用户已有选择。欢迎窗及菜单的双环和加减号在浅色下为纯黑，深色下为近白，高对比度下使用系统颜色。应用外观与可选的「同步 Codex 外观」分别设置。

两版的通用源码在根目录下。构建脚本按清单从 `editions/Effects/` 和 `editions/Trilingual/` 选取各自的随包说明。三语版额外使用该目录中的菜单、任务提醒、渲染模板及相关模块。预览页和工坊读取本版实际打包的界面代码。开屏、邀约和任务录音需单独提供，勿将这些文件或已嵌入录音的渲染脚本提交到源码仓库。

使用 PowerShell 7.2 或更新版本。将 [Node.js 24.24.0 官方 Windows x64 可执行文件](https://nodejs.org/dist/v24.24.0/win-x64/node.exe) 放在 `runtime/node.exe`。脚本会核对 SHA-256 和 OpenJS 签名。

```powershell
./tools/build.ps1 -NodeExe ./runtime/node.exe -Output ./build
```

选择一个空输出目录。构建产物包括 Windows 目录、同名 ZIP、独立的 `Studio.html` 和 `SHA256SUMS`。脚本默认构建版本为 `0.4.3`，如需指定其他语义版本号，可追加 `-Version <版本号>`。版本号用于目录、ZIP、一键版文件名和两种启动器的 Windows 产品版本。发布时请另行同步工坊版本标识、文档、截图和下载地址。

如需一键版，在相同构建命令后加 `-OneClick`。它使用 Windows 自带的 .NET Framework 4.x x64 C# 编译器，将本次构建的 ZIP 和逐文件 SHA-256 清单嵌入同名 EXE，输出目录的 `SHA256SUMS` 也会包含此文件。分发时请保留完整校验清单。项目不包含签名证书。

启动器按 ZIP 摘要区分同版本的不同构建。它在当前用户的本机目录准备文件后调用 `engine/Desktop.ps1`，与桌面入口共用商店应用、Node.js、会话身份与用户选择的检查。直接运行 ZIP 里的 `Start.cmd` 仍显示诊断输出。`engine/Welcome.ps1` 提供启动模式选择、首次确认与额度设置窗口。

在 Windows PowerShell 5.1 中运行 `.\tests\launcher.test.ps1 -Exe <一键版路径>`，同目录应有同名 ZIP。测试核对内嵌包、首次展开、复用、缺失或改动文件时的拒绝及恢复。只在临时目录启动写入测试标记的脚本，不打开真实客户端。可用 `-Scratch` 指定测试目录，完成后终端输出本次解压位置。

复核同人版时，可将发行包中的成品目录路径赋给 `$edition`，同时提供两张壁纸。以下示例假设目录名为 `edition`。

```powershell
$edition = './edition'
./tools/build.ps1 -NodeExe ./runtime/node.exe -Output ./build-edition -Day "$edition/themes/background.png" -Night "$edition/themes/dark/background.png"
```

这两个参数对应缪尔赛思固定预设，均需 3840 × 2160 的成品 PNG。日常更换图片可直接使用[离线工坊](guide.md#制作自己的主题)。

### 随 Windows 包附带开屏短片

使用 `-Cinema` 构建时还需要 Visual Studio 2022 C++ x64 生成工具和 Windows 10 或 11 SDK。仓库中的 `tools/build-audio.ps1` 将源码 `engine/OpeningAudio.cpp` 编译为 `engine/LeafVein.Audio.exe`。运行发行包无需安装编译器。直接从源码测试时，可在仓库根目录执行 `./tools/build-audio.ps1 -Output ./engine/LeafVein.Audio.exe`，输出路径须为空。

如需在本机复现两段开屏，请在仓库外准备一个目录，同时放入 `short.mp4`（6 秒）和 `full.mp4`（14 秒）。[桌面端](../engine/scripts/opening.mjs)读取的单个 MP4 文件不能超过 48 MiB。将该目录传给可选参数 `-Cinema`。下面的示例沿用上文的 `$edition` 和两张 PNG。

```powershell
./tools/build.ps1 -NodeExe ./runtime/node.exe -Output ./build-cinema -Day "$edition/themes/background.png" -Night "$edition/themes/dark/background.png" -Cinema ../cinema
```

默认构建音效版。若只需要日配开屏和无声字幕提醒，指定含日语混音的影片目录并加上 `-Edition Japanese`，使用独立的输出目录。此参数只设置包名、预览标识和无偏好时的 6 秒默认选项，不下载或修改音轨。两版的 `开屏预览.html` 由 `tools/cinema.mjs` 组装，播放器、画幅和双环逻辑与桌面版共用。单独发布的 `Studio.html` 不含影片。历史日配构建可参阅[包含八段提醒的完整命令](#前台计时字幕与日配提醒)。

```powershell
./tools/build.ps1 -NodeExe ./runtime/node.exe -Output ./build-jp -Day "$edition/themes/background.png" -Night "$edition/themes/dark/background.png" -Cinema ../cinema-jp -Edition Japanese
```

完成后，在桌面窗口的 **叶脉设置** 中分别预览两段短片，检查音量、静音和跳过，再切换对话，确认开屏没有重播。请将视频文件留在本机，不要提交到 Git。分享构建产物前请先核对[素材使用范围](../THIRD_PARTY_NOTICES.md)。

画幅与水波的坐标在 [framing.js](../studio/framing.js) 里统一计算。预设按《晨露》两段母片标定，使用同一等比变换定位影片、流形中心和涟漪。若换用自己的片子，请同步校准起止时间、焦点和安全边界，或关闭 **水波展开当前工作区**。测试时覆盖窄分屏、16∶10、最大化窗口和超宽屏，播放中改变窗口大小，确认水波散开时输入区已可用。

装有 Python、Playwright 和 Chromium 时，可用 `python tests/cinema.py ./build-cinema/LeafVein-0.4.3-win-x64` 离线验证两段开屏、启动落点、窗口缩放、声音受限时的交互、跳过、偏好设置和输入恢复。另可用 `python tests/preview.py ./build-cinema/LeafVein-0.4.3-win-x64` 核对独立 `开屏预览.html` 与缺片提示。测试使用临时页面，不连接客户端或更改系统入口。

同一目录还可运行 `python tests/parallel.py ./build-cinema/LeafVein-0.4.3-win-x64`。它分别模拟工作区比短片更早或更晚就绪，以及工作区已挂载但壁纸暂时隐藏的情况，检查播放器是否复用、双环是否等到壁纸可见才开始。它还会在加载中插入首次登录引导，确认开屏及时退场、引导页可以操作，进入模拟工作区后可重新挂载主题。实际启动时长须用桌面入口另测。

用 `python tests/audio.py ./build-cinema/LeafVein-0.4.3-win-x64` 验证无交互冷启动、长短片时钟、静音、跳过和助手不可用的情况。它使用离线页面，检查影片时间和音量指令。验证实际声音时，先保存有声选项，完全退出试用窗口，再从快捷方式打开。确认无需按键就能听到第一句，并检查按 M 暂时静音、再按恢复、Esc 停止以及水波结束后的尾音。

客户端能直接播放时沿用影片原声。只有用户保存了有声偏好、冷启动时有声播放被拒绝，才启动短时助手。它用 [Media Foundation Source Reader](https://learn.microsoft.com/en-us/windows/win32/medfound/tutorial--decoding-audio) 解码当前 MP4 的音轨，再由 [XAudio2](https://learn.microsoft.com/en-us/windows/win32/xaudio2/how-to--play-a-sound-with-xaudio2) 播放。影片继续充当时钟，播放器在暂停、恢复和静音时立即更新助手，正常播放时每 300 毫秒核对一次进度。

加载页使用现有的莱茵生命双环矢量路径，按接收的字节数绘制进度。首帧准备好后，播放器以进度环的实际位置和半径为起点，将首帧和浅金反光沿同一条曲线展开。窗口尺寸改变时重新计算圆心和最远的角。转场与影片同时播放，6 秒版用 605 毫秒，14 秒版用 895 毫秒。短版的日配从第 0.32 秒开始，检查时应确认此时已经看清敬礼动作。系统开启减少动态效果时，手动预览会直接显示影片。

测试还覆盖水纹与开口的位置、加载中跳过、旧传输迟到、重新播放、读取失败和系统减少动态效果。检查清晰度时，请按屏幕实际缩放比例分别查看加载标志和影片第一帧。

### 三语版

沿用上文的 `$edition`，将以下三个输入目录放在源码仓库之外。每版请分别指定空输出目录。

```powershell
./tools/build.ps1 -NodeExe ./runtime/node.exe -Output ./build/voice -Edition Trilingual -OneClick `
  -Day "$edition/themes/background.png" -Night "$edition/themes/dark/background.png" `
  -Cinema ../cinema-voice -Whispers ../whispers -CompletionAudio ../audio/completion
```

- `-Cinema` 接收六部已混音、带对应语种口型的 MP4。日配名为 `short.mp4` 和 `full.mp4`，中文在扩展名前加 `-zh`，英文加 `-en`。手动预览、冷启动与 Windows 声音助手使用同一选项。
- `-Whispers` 对应的 `ja`、`zh` 和 `en` 子目录各放下表的八个 MP3。`zh`、`en` 各放一份 `cues.json`，键为去掉扩展名的文件名。每条含 `first`，第二行 `second` 和出现时间 `cue`（毫秒）须成对提供。日配沿用内置字幕时序。
- `-CompletionAudio` 用于 11 个任务录音。日配放在此目录根部，中配和英配分别放在 `zh/` 和 `en/`。三个目录各提供 `complete-01.mp3`、`complete-02.mp3`、`approval-01.mp3`。中配另加 `approval-02.mp3` 和 `approval-03.mp3`。单个文件为 1 至 512 KiB。

`-OneClick` 生成同名 EXE。对外提供两个版本时，将两份 `SHA256SUMS` 的条目合并到一个文件，核对两份 EXE、两份 ZIP 以及纯音效版目录里的独立 `Studio.html`。

### 前台计时、字幕与日配提醒

`tools/build.ps1` 会把计时和八组字幕打进两个桌面版。若省略 `-Whispers`，即便选了日语开屏，工作区也只使用无声字幕。向音效版传入录音目录会报错。0.4.3 的三语版必须提供上述三组素材。定时提醒和前台计时初始都关闭。

如有权使用对应录音，请将已裁好的八个 44.1 kHz 单声道 MP3 放在仓库外的同一目录，构建时使用独立的输出目录。

```powershell
./tools/build.ps1 -NodeExe ./runtime/node.exe -Output ./build-jp-voice -Day "$edition/themes/background.png" -Night "$edition/themes/dark/background.png" -Cinema ../cinema-jp -Edition Japanese -Whispers ../whispers-jp
```

| 文件名 | 语音包与编号 | 参考选段（秒） |
| --- | --- | --- |
| `walk.mp3` | 时装 036 | 16.97 至结尾 |
| `water.mp3` | 经典 004 | 6.06 至 9.72 |
| `care.mp3` | 时装 042 | 开头至 3.60 |
| `candy.mp3` | 经典 022 | 完整 |
| `rest.mp3` | 时装 010 | 8.56 至结尾 |
| `umbrella.mp3` | 经典 029 | 完整 |
| `pause.mp3` | 经典 036 | 开头至 4.44 |
| `break.mp3` | 经典 030 | 1.70 至结尾 |

[构建脚本](https://github.com/5942beat-dotcom/LeafVein/blob/v0.4.3/tools/whispers.mjs)只修改桌面渲染模板的打包副本，写入[提醒模块](https://github.com/5942beat-dotcom/LeafVein/blob/v0.4.3/studio/whispers.js)和指定版本的数据。离线工坊、独立开屏预览和启动准备页不加载提醒录音。换用录音时核对静音、句尾及第二行字幕的时间。不要向源码仓库提交录音或带录音的渲染模板。

运行 `python tests/whispers.py <日配版解压目录>`，可在末尾传入截图目录。测试使用离线页面和加速时钟，覆盖定时、试听、空闲、字幕、受限播放和清理。再运行 `python tests/editions.py <音效版解压目录> <日配版解压目录>`，检查八段日配解码、音效版不调用播放器、字幕轮换及换版后设置互不影响。请核对[录音来源及使用范围](../THIRD_PARTY_NOTICES.md#缪缪的悄悄话)。

## 参考与许可

从 0.4.0 β3 许可修订发行起，本项目对有权授权且明确采用[新协议](../LICENSE)的新增原创部分禁止未经相应权利人书面许可的有偿再分发，允许正常商业工作。原有 MIT 权利和第三方许可不变。合并外部贡献不代表取得重新许可权，请保留来源、版权声明和原许可。游戏美术、录音、合成语音与影片等需另行取得相应授权。

两种 Windows 包都须包含根目录的 LICENSE、legal/leafvein-mit.txt、对应版本的 THIRD_PARTY_NOTICES.md 及全部适用的第三方许可。工坊内嵌新旧许可及相关声明。仅修改版本号或重新打包不会改变原有授权。


画幅实现查阅了 [MDN 的 object-fit 说明](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/object-fit) 和 [Plyr 的样式](https://github.com/sampotts/plyr/blob/master/src/sass/plyr.scss)（[MIT](https://github.com/sampotts/plyr/blob/master/LICENSE.md)）。播放使用浏览器原生视频和动画接口，未引入 Plyr 代码或依赖。快捷方式管理采用 Windows [Shell Links](https://learn.microsoft.com/en-us/windows/win32/shell/links)。

布局交互参考了 [Penpot 的图层分组](https://help.penpot.app/user-guide/designing/layers/)、[Moveable 的拖动与缩放](https://github.com/daybrush/moveable)和 [W3C 的拖动替代操作指引](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)。窗口使用原生控件实现，未引入这些项目的代码。调研中核对了 [Penpot 的 MPL 2.0](https://github.com/penpot/penpot/blob/develop/LICENSE)、[Moveable 的 MIT](https://github.com/daybrush/moveable/blob/master/LICENSE) 和 [react-rnd 的 MIT](https://github.com/bokuweb/react-rnd/blob/master/LICENSE)。

仓库中实际使用的第三方代码、图形及其许可见[第三方声明](../THIRD_PARTY_NOTICES.md)。提交改动时请保留相关署名。分享工程和截图前，请检查原图授权、账号资料和私人工作区内容。
