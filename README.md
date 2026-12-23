# LeafVein · 叶脉

为 Windows 上的 ChatGPT / Codex 桌面窗口做的一款非官方主题工具。左边是标志和可选的额度条，右边是人物档案。正文和输入框留在中间。

**[下载 Windows x64 免安装包](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.1.0-beta.1/LeafVein-0.1.0-beta.1-win-x64.zip)** · [只下载离线主题工坊](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.1.0-beta.1/Studio.html) · [版本说明和校验值](https://github.com/5942beat-dotcom/LeafVein/releases/tag/v0.1.0-beta.1)

![叶脉离线工坊预览，暖白底、双环和缪尔赛思](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.1.0-beta.1/Preview-Light.png)

*图为离线工坊的示例工作区和模拟额度。[查看深青版](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.1.0-beta.1/Preview-Dark.png)。*

## 第一次用

1. 下载上面的 **win-x64.zip** 并完整解压到本机普通目录。Windows 包含运行环境和暖白、深青两张缪尔赛思同人壁纸。GitHub 的 Source code 压缩包提供源码和原创银杏图案。
2. 想先看看效果，双击 `Studio.html`，用 Edge 或 Chrome 打开。工坊可离线使用，无需登录。
3. 想在真实窗口里用，先阅读[安全说明](SECURITY.md)，然后双击 `Start.cmd`。首次选择“是”开启额度，“否”只启用主题，“取消”退出。独立窗口可能需要重新登录，日常快捷方式保持原样。
4. 使用完毕，请先保存工作，再双击 `Restore.cmd`。只点窗口右上角的关闭按钮，应用可能仍驻留在后台。

> [!WARNING]
> 桌面模式使用本机调试端口 `127.0.0.1:9437`。本机其他程序可能通过它读取或操作独立窗口。请仅在可信的个人电脑上使用，不要转发端口。窗口使用独立的浏览器配置目录，项目、账号和后端状态仍可能与日常客户端共享。单独使用离线工坊不打开该端口。

## 这版能做什么

- 内置壁纸跟随客户端明暗。左上角标志描线、人物和额度依次淡入，全程约 2.8 秒。支持系统的“减少动态效果”。窄窗口会收起侧边装饰，给正文留空间。
- 显示 **5 小时与每周剩余量**、分段进度条和重置时间。使用本机签名 Codex CLI 的 [app-server 接口](https://learn.chatgpt.com/docs/app-server)。窗口可见时约每 3 分钟刷新一次。账号可能与独立窗口不同。没有返回的时段显示“—”，没有可用 CLI 时只启用壁纸。
- 工坊可切换缪尔赛思成品、银杏图案和自己的立绘。支持 PNG、WebP、JPG，可调整自定义图案的位置、大小、浓度、饱和度和点阵渐隐。保存自定义工程时会包含原图，请留意分享范围。

| 想做的事 | 操作 |
| --- | --- |
| 切换额度开关 | 先运行 `Restore.cmd`，再运行 `Settings.cmd`，然后重新启动 |
| 换成自己的画面 | 在工坊导出 4K 壁纸，运行 `Apply.cmd` 选中 PNG。图片最大 10 MiB，导入后固定使用该颜色版本 |
| 回到随包主题 | 运行 `Default.cmd`，恢复随客户端明暗切换 |
| 检查当前窗口 | 在独立窗口打开时运行 `Check.cmd` |
| 只用原生配色 | 如客户端提供外观导入，复制工坊里的配色，或使用 `themes/light`、`themes/dark` 下的 `codex-theme.txt`。不包含图案、动效和额度 |
| 交给其他主题管理器 | 工坊可导出 Codex Dynamic Skin 三文件静态 ZIP。其他工具中的裁切和布局可能不同 |

## 兼容范围和常见问题

- Windows x64。此版按微软商店应用 `OpenAI.Codex_2p2nqsd0c76g0!App`、`app\ChatGPT.exe` 适配，本机验证版本为 `26.1215.9514.0`。不同的商店包、独立安装版本和未来界面更新可能不兼容。网页版、macOS 和 Linux 可试用离线工坊，桌面脚本仅支持 Windows。
- 桌面模式不会修改安装包、日常快捷方式或添加自启动。客户端更新后若布局异常，先保存工作并运行 `Restore.cmd`，从原有入口打开日常客户端。不要让两个窗口同时占用同一会话。
- 如提示端口被占用，工具会停止。请勿结束来源不明的进程。若窗口还在，优先使用启动它的那一份 `Restore.cmd`。
- 若系统限制运行脚本，请先用 `Get-FileHash .\LeafVein-0.1.0-beta.1-win-x64.zip -Algorithm SHA256` 对照发布页。确认下载可信且设备策略允许后，如 ZIP 属性有“解除锁定”，可仅对这一个 ZIP 操作后重新解压。无需管理员权限，无需降低系统执行策略。受管理设备请遵守管理员要求。

## 从源码运行

源码版需要官方签名的 OpenJS Node.js 22.4 或更新版本。Windows 用户可以直接运行 `Start.cmd` 体验银杏主题。以下命令不依赖 npm 安装。

```powershell
node tools/studio.mjs dist
node --test tests/*.test.mjs
node engine/scripts/injector.mjs --self-test --port 9437
```

用 Python、Playwright 和 Chromium 做额外的离线检查，可运行 `python tests/studio.py dist/Studio.html`。测试会执行真实的浏览器下载、主题校验和工程往返，不连接桌面账号。

用 PowerShell 7.2 或以上构建 Windows 包，准备 [Node.js 24.24.0 官方 Windows x64 可执行文件](https://nodejs.org/dist/v24.24.0/win-x64/node.exe)。构建脚本会检查文件哈希与签名，输出目录须为空。

```powershell
./tools/build.ps1 -NodeExe ./runtime/node.exe -Output ./build
```

默认构建包含银杏图案。要复核同人版，可从对应 Release 解压成品，以 `-Day`、`-Night` 分别指定包内 `themes/background.png` 和 `themes/dark/background.png`。这两个参数对应本版固定的缪尔赛思预设。请勿将未获许可的私人素材或账号文件提交到源码仓库。

## 致谢与许可

自编代码和原创银杏图案采用 [MIT](LICENSE)。感谢 [Codex Dynamic Skin](https://github.com/CCDawn/Codex-Dynamic-Skin)、[RhineLabUI](https://github.com/LBEILC/RhineLabUI) 和 [Antigravity Rhine Theme](https://github.com/soulunamoonyue/antigravity-rhine-theme)。

**《明日方舟》游戏素材不随代码授权。** 缪尔赛思形象与立绘、莱茵生命及生态科标志等权利归鹰角网络及相关权利人所有。本作品为非官方同人制作，仅供个人学习和非商业交流。声明不能代替素材授权。详见[第三方声明和许可](THIRD_PARTY_NOTICES.md)。
