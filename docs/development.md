[叶脉首页](../README.md)　/　开发说明

# 从源码运行叶脉

源码默认使用原创银杏图案，Git 仓库不包含《晨露》的视频文件。想体验缪尔赛思成品和两段开屏，可以直接下载 [Windows 同人发行包](https://github.com/5942beat-dotcom/LeafVein/releases/tag/v0.4.0-beta.2)。运行桌面模式前请阅读[安全说明](../SECURITY.md)。

## 构建离线工坊

在仓库根目录执行以下命令。需要 Node.js 22.4 或更新版本，无需安装 npm 包。

```powershell
node tools/studio.mjs dist
```

用 Edge 或 Chrome 打开 `dist/Studio.html`。单文件已包含排版逻辑、样式和声明，可以离线使用。要在工坊中载入同人版固定预设，可在输出目录后依次传入对应发行包中的暖白、石墨 PNG 路径。工坊可预览双环动效和布局，构建时不会把开屏视频嵌入 HTML。

## 运行桌面版

需要 Windows x64、[兼容的商店应用](guide.md#开始之前)和带 OpenJS 官方签名的 Node.js。确认 `node.exe` 在 PATH 中，然后运行 `.\Start.cmd`。用 ChatGPT 原生托盘退出，必要时再用同目录下的 `.\Restore.cmd` 检查残留实例。

| 目录 | 可以从哪里入手 |
| --- | --- |
| `studio/` | 布局规则、窗口控件、工坊画布、PNG 布局参数与静态主题导出 |
| `engine/` | Windows 入口、独立窗口校验、壁纸适配与可选额度读取 |
| `themes/` | 默认壁纸、浅深两版样式和 Codex 配色 |
| `tools/` | 单文件工坊和 Windows 发行包构建脚本 |

## 验证改动

```powershell
node --test tests/*.test.mjs
node engine/scripts/injector.mjs --self-test --port 9437
powershell.exe -NoProfile -NonInteractive -File tests/listeners.test.ps1
powershell.exe -NoProfile -NonInteractive -File tests/tool-roots.test.ps1
powershell.exe -NoProfile -NonInteractive -STA -File tests/shortcuts.test.ps1
powershell.exe -NoProfile -NonInteractive -STA -File tests/shell.test.ps1
powershell.exe -NoProfile -NonInteractive -STA -File engine/ShortcutDialog.ps1 -Inspect
```

快捷方式测试只操作临时目录，实际调用 Windows Shell 打开一个写入标记的测试脚本。最后一条命令只统计本机可新建、替换、还原、移除及受保护的入口，不列出私人路径。

`tests/shell.test.ps1` 在屏幕外创建独立的测试窗口，检查任务栏应用标识、客户端自有的关窗行为、原实例唤回与退出确认。`tests/watch-exit.test.mjs` 使用临时回环端口，检查无页面、重试和查询过程中原连接关闭时的助手退出。两项测试都不操作真实聊天。`engine/Shell.cs` 只在原窗口缺少应用标识时补上商店标识，不注册额外托盘。

已安装 Python、Playwright 及其 Chromium 浏览器时，可以对刚生成的工坊运行离线测试。

```powershell
python tests/studio.py dist/Studio.html
python tests/layout.py dist/Studio.html
python tests/navigation.py
python tests/motion.py
python tests/appearance.py
python tests/appearance_menu.py
python tests/meters.py
powershell.exe -NoProfile -NonInteractive -STA -File tests/location.test.ps1
```

前两项测试会在浏览器中导出文件、校验主题包、保存并重新打开工程。第三项在离线样页中切换缓存对话、延迟挂载消息区、开关右侧预览，并检查后台页面变宽或变窄后重新显示的布局。第四项用模拟侧栏检查切换反馈、分屏边界、试播、偏好兼容、专注模式和系统减少动态效果。从 navigation.py 到 meters.py 均可在脚本名后传入同版本的解压目录。定位测试用 `-Root` 指定解压目录。它检查 Windows 界面，用模拟许可和坐标验证状态变化，不获取真实位置。测试使用临时目录和示例数据。要验证真实客户端中的布局，还需在独立窗口中检查宽窄窗口、浅深外观、额度开关、保存与退出。

`tests/appearance.py` 比对浏览器实际载入的两张 4K 壁纸与原文件，切换系统及应用外观，验证输入框、工具界面和旧版导入布局。`tests/tool-roots.test.ps1` 在测试进程内模拟临时目录缺失、重复路径和网络路径，并检查桌面页面筛选。

`python tests/meters.py` 在断网样页中用模拟时钟验证四种开关组合、切换会话、流式估算、分段计数、权限与窄栏布局。第二个可选参数是截图目录。`tests/speed.test.mjs` 校验时间窗口和计数重置，`tests/usage.test.mjs` 校验关闭额度后不触发新的查询。实际客户端是否转发事件要在当前版本核对。

桌面版把双环、立绘、阅读底色和数据放在同一个 `#leafvein-print` 背景层，按对话栏的可用宽度裁切。切回保留的页面时，先复用该消息区上次测得的位置，再由 `ResizeObserver` 在绘制前校正。位置和透明度变量只写入背景层。

客户端还会在聊天区背后单独绘制一层底色。叶脉仅在背景层存在时让当前页面的这层底色透明。`navigation.py` 分别隐藏双环、立绘和额度，对比前后截图，检查各自的可见区域。实机验证时请查看新聊天和已有对话两侧，确认右侧预览未受影响，退出主题后原底色恢复。只核对尺寸和透明度无法发现遮挡。

外观测试使用离线页面和模拟时钟。`tests/appearance_menu.py` 检查手动覆盖、原生外观恢复、离线选址、跨日照边界、休眠唤醒和清除设置。`tests/solar.test.mjs` 用[日本国立天文台的东京日出日落表](https://eco.mtk.nao.ac.jp/koyomi/dni/2026/s1306.html)核对四季样本，并验证极昼、极夜、夏令时和跨日期线的表现。

定位许可由前台的 `engine/LocationDialog.ps1` 处理。页面只可发起请求或取消等待。Windows 授权与定位结果在测试中由固定样本模拟，`tests/location.test.ps1` 用本地文件夹验证 WinRT 异步调用，不申请真实定位。另用 `tests/location.test.mjs` 验证请求来源、并发、拒绝、断开与结果范围。手动验证真实定位时，由使用者自行点击许可并核对结果。

## 构建 Windows 包

使用 PowerShell 7.2 或更新版本。将 [Node.js 24.24.0 官方 Windows x64 可执行文件](https://nodejs.org/dist/v24.24.0/win-x64/node.exe) 放在 `runtime/node.exe`。脚本会核对 SHA-256 和 OpenJS 签名。

```powershell
./tools/build.ps1 -NodeExe ./runtime/node.exe -Output ./build
```

选择一个空输出目录。构建产物包括 Windows 目录、同名 ZIP、独立的 `Studio.html` 和 `SHA256SUMS`。脚本默认构建版本为 `0.4.0-beta.2`，如需指定其他语义版本号，可追加 `-Version <版本号>`。它只更改目录和 ZIP 名称。发布时请另行同步工坊版本标识、文档、截图和下载地址。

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

默认构建音效版。若只需要日配开屏和无声字幕提醒，指定含日语混音的影片目录并加上 `-Edition Japanese`，使用独立的输出目录。此参数只设置包名、预览标识和无偏好时的 6 秒默认选项，不下载或修改音轨。两版的 `开屏预览.html` 由 `tools/cinema.mjs` 组装，播放器、画幅和双环逻辑与桌面版共用。单独发布的 `Studio.html` 不含影片。重现公开日配版请参阅[包含八段提醒的完整命令](#前台计时字幕与日配提醒)。

```powershell
./tools/build.ps1 -NodeExe ./runtime/node.exe -Output ./build-jp -Day "$edition/themes/background.png" -Night "$edition/themes/dark/background.png" -Cinema ../cinema-jp -Edition Japanese
```

完成后，在桌面窗口的 **叶脉设置** 中分别预览两段短片，检查音量、静音和跳过，再切换对话，确认开屏没有重播。请将视频文件留在本机，不要提交到 Git。分享构建产物前请先核对[素材使用范围](../THIRD_PARTY_NOTICES.md)。

画幅与水波的坐标在 [framing.js](../studio/framing.js) 里统一计算。预设按《晨露》两段母片标定，使用同一等比变换定位影片、流形中心和涟漪。若换用自己的片子，请同步校准起止时间、焦点和安全边界，或关闭 **水波展开当前工作区**。测试时覆盖窄分屏、16∶10、最大化窗口和超宽屏，播放中改变窗口大小，确认水波散开时输入区已可用。

装有 Python、Playwright 和 Chromium 时，可用 `python tests/cinema.py ./build-cinema/LeafVein-0.4.0-beta.2-win-x64` 离线验证两段开屏、启动落点、窗口缩放、声音受限时的交互、跳过、偏好设置和输入恢复。另可用 `python tests/preview.py ./build-cinema/LeafVein-0.4.0-beta.2-win-x64` 核对独立 `开屏预览.html` 与缺片提示。测试使用临时页面，不连接客户端或更改系统入口。

同一目录还可运行 `python tests/parallel.py ./build-cinema/LeafVein-0.4.0-beta.2-win-x64`。它分别模拟工作区比短片更早或更晚就绪，以及工作区已挂载但壁纸暂时隐藏的情况，检查播放器是否复用、双环是否等到壁纸可见才开始。它还会在加载中插入首次登录引导，确认开屏及时退场、引导页可以操作，进入模拟工作区后可重新挂载主题。实际启动时长须用桌面入口另测。

用 `python tests/audio.py ./build-cinema/LeafVein-0.4.0-beta.2-win-x64` 验证无交互冷启动、长短片时钟、静音、跳过和助手不可用的情况。它使用离线页面，检查影片时间和音量指令。验证实际声音时，先保存有声选项，完全退出试用窗口，再从快捷方式打开。确认无需按键就能听到第一句，并检查按 M 暂时静音、再按恢复、Esc 停止以及水波结束后的尾音。

客户端能直接播放时沿用影片原声。只有用户保存了有声偏好、冷启动时有声播放被拒绝，才启动短时助手。它用 [Media Foundation Source Reader](https://learn.microsoft.com/en-us/windows/win32/medfound/tutorial--decoding-audio) 解码当前 MP4 的音轨，再由 [XAudio2](https://learn.microsoft.com/en-us/windows/win32/xaudio2/how-to--play-a-sound-with-xaudio2) 播放。影片继续充当时钟，播放器在暂停、恢复和静音时立即更新助手，正常播放时每 300 毫秒核对一次进度。

加载页使用现有的莱茵生命双环矢量路径，按接收的字节数绘制进度。首帧准备好后，播放器以进度环的实际位置和半径为起点，将首帧和浅金反光沿同一条曲线展开。窗口尺寸改变时重新计算圆心和最远的角。转场与影片同时播放，6 秒版用 605 毫秒，14 秒版用 895 毫秒。短版的日配从第 0.32 秒开始，检查时应确认此时已经看清敬礼动作。系统开启减少动态效果时，手动预览会直接显示影片。

测试还覆盖水纹与开口的位置、加载中跳过、旧传输迟到、重新播放、读取失败和系统减少动态效果。检查清晰度时，请按屏幕实际缩放比例分别查看加载标志和影片第一帧。

### 前台计时、字幕与日配提醒

`tools/build.ps1` 会把计时和八组字幕打进两个桌面版。若省略 `-Whispers`，即便选了日语开屏，工作区也只使用无声字幕。向音效版传入录音目录会报错。`v0.4.0-beta.2-jp` 公开包同时传入日语影片和八段提醒录音。定时提醒和前台计时初始都关闭。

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

[构建脚本](https://github.com/5942beat-dotcom/LeafVein/blob/v0.4.0-beta.2/tools/whispers.mjs)只修改桌面渲染模板的打包副本，写入[提醒模块](https://github.com/5942beat-dotcom/LeafVein/blob/v0.4.0-beta.2/studio/whispers.js)和指定版本的数据。离线工坊、独立开屏预览和启动准备页不加载提醒录音。换用录音时核对静音、句尾及第二行字幕的时间。不要向源码仓库提交录音或带录音的渲染模板。

运行 `python tests/whispers.py <日配版解压目录>`，可在末尾传入截图目录。测试使用离线页面和加速时钟，覆盖定时、试听、空闲、字幕、受限播放和清理。再运行 `python tests/editions.py <音效版解压目录> <日配版解压目录>`，检查八段日配解码、音效版不调用播放器、字幕轮换及换版后设置互不影响。请核对[录音来源及使用范围](../THIRD_PARTY_NOTICES.md#缪缪的悄悄话)。

## 参考与许可

画幅实现查阅了 [MDN 的 object-fit 说明](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/object-fit) 和 [Plyr 的样式](https://github.com/sampotts/plyr/blob/master/src/sass/plyr.scss)（[MIT](https://github.com/sampotts/plyr/blob/master/LICENSE.md)）。播放使用浏览器原生视频和动画接口，未引入 Plyr 代码或依赖。快捷方式管理采用 Windows [Shell Links](https://learn.microsoft.com/en-us/windows/win32/shell/links)。

布局交互参考了 [Penpot 的图层分组](https://help.penpot.app/user-guide/designing/layers/)、[Moveable 的拖动与缩放](https://github.com/daybrush/moveable)和 [W3C 的拖动替代操作指引](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)。窗口使用原生控件实现，未引入这些项目的代码。调研中核对了 [Penpot 的 MPL 2.0](https://github.com/penpot/penpot/blob/develop/LICENSE)、[Moveable 的 MIT](https://github.com/daybrush/moveable/blob/master/LICENSE) 和 [react-rnd 的 MIT](https://github.com/bokuweb/react-rnd/blob/master/LICENSE)。

仓库中实际使用的第三方代码、图形及其许可见[第三方声明](../THIRD_PARTY_NOTICES.md)。提交改动时请保留相关署名。分享工程和截图前，请检查原图授权、账号资料和私人工作区内容。
