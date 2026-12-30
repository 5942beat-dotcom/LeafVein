# LeafVein Mac · 0.4.3 Preview 1（非官方移植）

这是面向 Apple 芯片 Mac 的独立辅助应用，基于 [LeafVein v0.4.3](https://github.com/5942beat-dotcom/LeafVein/releases/tag/v0.4.3)。仅供免费使用与测试。无上游作者、OpenAI 或游戏权利人背书。保留 ChatGPT.app 的原始签名，不修改内部文件，不开放调试端口。

## 兼容范围

| 项目 | 要求和验证情况 |
| --- | --- |
| 处理器 | Apple Silicon，M1 或更新的 M 系列，arm64。没有 Intel 版本 |
| 最低系统 | macOS 14.0 Sonoma。编译目标及 Info.plist 均设为 14.0。macOS 13 及更早版本不支持 |
| 运行验证 | Apple Silicon，macOS 27.3.1（26C91），ChatGPT.app 26.1218.102019，Python 3.14。仅这一组环境完成实机验证 |
| 其他版本 | macOS 14、15、26 和其他 27.x 版本仅列为目标环境，尚未逐版实测。未来版本兼容性待验证 |
| 客户端 | 已在「应用程序」中安装带 Codex 的 ChatGPT.app，标识符为 com.openai.codex。仅安装 CLI 或网页端无法显示浮层 |
| 依赖 | [Python 3.11 或更新的 3.x](https://www.python.org/downloads/macos/)，推荐 python.org 标准安装或 Homebrew 的 python3。使用标准库，不需要 pip 包。安装时建议预留 600 MiB |
| 签名 | 本地临时签名，未使用 Apple Developer ID，未经 Apple 公证。下载版可能被 Gatekeeper 拦截，建议审阅源码后本机编译。无需关闭系统安全功能 |

客户端硬件及系统要求可查阅 [OpenAI 的说明](https://help.openai.com/en/articles/9275200-downloading-the-chatgpt-macos-app)。能够启动客户端不代表浮层在所有版本上都已验证。

## 安装与试用

1. 解压 Mac 预览版 ZIP，核对发布页的 SHA-256。将 **LeafVein Mac.app** 拖到「应用程序」或自己的 Applications 文件夹。请先退出其他叶脉辅助程序，避免重复覆盖。
2. 打开应用。首次运行可选择作者发布的 **LeafVein-0.4.3-Voice-win-x64.zip** 或选择从 GitHub 下载（约 232 MiB）。请先确认有权使用相关素材。不要解压选入的原包。Mac 版仅在本机提取指定静态资源、短片、语音和工坊代码，不运行 Windows 安装程序。原包 SHA-256 必须为 `addc43d6a52f0f95c0546ea90aef4c0630cb50cefe42a08a580de381c08b48a5`。
3. 选择「仅启动浮层」或「应用配色并启动」。可随时从菜单栏叶子进入外观操作。应用配色会备份并替换默认 Codex 配置中的两组外观。遇到非标准格式时请保留浮层模式。
4. 右下角 ∞ → 提醒开屏，可选 6 秒、14 秒、双环或关闭。默认 6 秒日配、声音关闭。选择播放声音后点预览，按 M 切换本次静音，Esc 跳过。中、日、英三语与八组休息邀约均来自本机导入的作者资源。
5. 在「工作区 → 窗口布局」或按 Control + Option + L 调整档案、标志和数据。⌘Z 撤销，⇧⌘Z 重做。侧栏宽度改变后请调整「侧栏留白」。菜单栏支持打开离线工坊。可导入工坊生成的 16:9 PNG。
6. 在「外观排版」切换明暗，或选择城市、坐标、单次定位来计算日出日落。单次定位需要系统许可。要同步客户端，请明确打开同步选项。字体修改需先应用 Codex 配色。若客户端未即时刷新，请等待任务结束再重启。

## 数据、风险与差异

- 默认关闭用量、计时、任务和休息提醒。启用对应数据项后，助手只在本机检查默认 `~/.codex/sessions` 今天和昨天的近期主会话，读取日志首行和末尾最多 1 MiB。不会把会话正文交给界面或上传。单独开启 CLI 额度查询后，会调用客户端自带 CLI 的账号额度服务，使用当前 CLI 登录身份，不一定与窗口一致。无数据的额度显示横线。
- 速度按用量记录差值估算，可能含推理与工具输出。活跃日志不一定对应正在查看的对话。后台提醒取决于日志事件和系统节能状态，审批语音可试听，自动审批提醒未在真实审批中验证，不代替系统通知或人工决策。不会自动批准操作。
- 使用 AppKit 浮窗、WebKit、AVFoundation 和 macOS 窗口边界。在普通工作模式下鼠标穿透装饰，点击入口后参与交互。无法精确识别内部标签页、消息卡片和分栏，可能遮挡局部内容。可启用避让或专注模式。不提供 Windows 独立窗口、内部代码块底板或按可见正文逐字测速。
- GUI 开屏、语音与数据均依赖导入成功。尚未验证真实定位、在线 CLI 额度请求、冷启动新聊天及所有显示器布局。未添加系统登录项。

## 还原与卸载

先在叶子菜单选择「恢复 Codex 外观」，确认原有配色已恢复，再退出程序并移除应用。该操作覆盖应用配色后另行改动的两组主题。未修改的其他配置会保留。应用仅处理默认的 `~/.codex/config.toml`，不适用于符号链接或自定义 CODEX_HOME。如果创建过桌面快捷方式，先在工作区移除。

导入资源、用户 PNG 和外观备份位于 `~/Library/Application Support/LeafVeinMacPreview`。确认已还原且无需保留图片和备份后，可将该专用文件夹移至废纸篓。设置域为 `local.leafvein.macpreview`。

## 从源码构建

在 Apple Silicon Mac 上安装 Xcode Command Line Tools。在本仓库根目录运行下列命令。若使用发行包中的源代码，请在含有 macos、LICENSE 和 legal 的目录中运行。

```sh
bash macos/build.sh
codesign --verify --strict --verbose "macos/build/LeafVein Mac.app"
```

输出位于 `macos/build/LeafVein Mac.app`。已有构建时可指定新的绝对路径作为第一个参数。脚本不会下载资源或改变 Codex 配置。用 `python3 macos/test_setup.py /path/to/LeafVein-0.4.3-Voice-win-x64.zip` 在临时目录运行导入与配置往返测试。

## 来源和修改

Copyright © 2026 5942beat-dotcom and LeafVein contributors。保留项目[许可全文](../LICENSE)、[第三方声明](../THIRD_PARTY_NOTICES.md)及 [legal](../legal) 中的许可。未经相应授权禁止有偿再分发。游戏素材、商标、录音、短片和合成语音另有权利人，Mac ZIP 不附带这些资源。

本移植新增 macOS 窗口与菜单、设置界面、导入器、计时与本地日志适配、配色备份及恢复。首次导入时在本机调整原版布局编辑器的快捷键和显示区域，适配透明背景、日照、进度标记、开屏和工坊。改动局限于 Mac 辅助应用及其专用数据目录，不需要更改 Windows 代码。
