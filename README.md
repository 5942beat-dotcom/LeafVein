# 晨露 Morning Dew · Antigravity 桌面插件

![晨露 1.4.7 β1 · 缪尔赛思 · 中日英三语配音](agy/docs/cover.png)

博士，今天想听缪尔赛思用哪种语言问好？在工作区点开双环，可以换一段问候，也可以约好休息时间。离开窗口后，任务完成或需要你审批时，她还会提醒你回来看看。

## 下载晨露 · Windows x64

**首次安装，请选第一行的「安装向导 EXE」。** 一个文件内含三语版和纯音效版，也能用来换版。用向导装好后无需再装 ZIP。已安装 1.4.7 β1 的用户无需重装。

| 下载项 | 包含内容 | 下载 |
| --- | --- | --- |
| **图形安装向导** | 内含下方两个版本，离线安装，仅启用所选版本 | [安装向导 EXE · 160.3 MiB](https://github.com/5942beat-dotcom/LeafVein/releases/download/agy-v1.4.7-beta.1/MorningDew-1.4.7-beta.1-Setup-win-x64.exe) |
| **三语版** | 中、日、英两段开屏、八句悄悄话和任务语音 | [三语版 ZIP · 118.4 MiB](https://github.com/5942beat-dotcom/LeafVein/releases/download/agy-v1.4.7-beta.1/MorningDew-1.4.7-beta.1-Voice-win-x64.zip) |
| **纯音效版** | 保留角色画面、环境音、休息字幕和提示音，无人声 | [音效版 ZIP · 40.6 MiB](https://github.com/5942beat-dotcom/LeafVein/releases/download/agy-v1.4.7-beta.1/MorningDew-1.4.7-beta.1-win-x64.zip) |
| **离线工坊** | 只做 4K 壁纸时下载，用浏览器打开 | [Studio-AGY.html · 4.7 MiB](https://github.com/5942beat-dotcom/LeafVein/releases/download/agy-v1.4.7-beta.1/Studio-AGY.html) |

**手动安装可选 ZIP。** 文件名带 `-Voice` 的是三语版，不带的是纯音效版，任选一份即可。两个 ZIP 都含使用说明、开屏预览、离线工坊和维护工具。

**向导 SHA-256**　`6f0d2cc7b4e592f96a2e94ee5d9b2985b75a7e91dd71b6e9ab4a67f25108eaf8`

[ZIP 和工坊的 SHA-256 清单](https://github.com/5942beat-dotcom/LeafVein/releases/download/agy-v1.4.7-beta.1/SHA256SUMS) · [Codex 版《叶脉》](https://github.com/5942beat-dotcom/LeafVein/releases/tag/v0.4.0-beta.3-license) · [晨露 1.4.7 β1 发布页](https://github.com/5942beat-dotcom/LeafVein/releases/tag/agy-v1.4.7-beta.1)

## 用图形向导安装

1. **准备桌面端。** 安装 Windows x64 版 Google Antigravity（AGY）并打开一次。保存工作，等任务结束，从系统托盘完全退出 AGY。
2. **核对下载。** 在下载文件夹打开 PowerShell，运行 `Get-FileHash .\MorningDew-1.4.7-beta.1-Setup-win-x64.exe`。与上方 SHA-256 逐位核对，字母大小写不影响结果。若不一致，请勿运行。
3. **选版并安装。** 以普通用户身份双击带 `Setup` 的 EXE。想听中、日、英配音，选上方「三语版」。只想听环境音和提示音，选下方「纯音效版」。点「检查环境」，看到「可以安装」后，再点「安装晨露」。

向导需要 .NET Framework 4.8。适配基线为 AGY 2.43.1，使用桌面端自带的 Node 环境或兼容的 Node 22。

### 第一次启动

- **已有专用代理或调试启动器**　保留原入口和参数，按平时的方式启动。确认原入口支持 `--remote-debugging-port=0`。向导不会带入专用启动参数，也不会替换快捷方式。
- **直接使用原版 AGY**　点「启动选项」，阅读本机调试说明。复选框默认未勾选。同意后再勾选，点「同意并启动」。只对本次启动有效，也可返回并稍后启动。
- **进入工作区**　如有欢迎页，先完成初始设置并登录。按 `Alt + Shift + D` 或点右下角双环打开设置。没看到双环时，在「插件 → 已安装」中确认「晨露 · 莱茵生命」已启用。

**下次启动**　已有专用启动器时继续从原入口打开。使用向导时，完全退出 AGY 后重新打开同一个 EXE，选择已装版本，点「检查环境」→「开始使用」→「启动选项」，按提示确认。

### 备选方式 · ZIP 手动安装

1. 下载一份 ZIP 和 `SHA256SUMS`，按同名文件核对摘要。右键选「全部解压」，解压到新文件夹，可先打开 `从这里开始.html` 查看说明。
2. 保存工作并完全退出 AGY。依次运行 `Check.cmd` 和 `Install.cmd`，检查未通过时先处理提示。
3. 有专用启动器时沿用原入口，跳过 `Start.cmd`。原版 AGY 每次完全退出后，在解压目录运行 `Start.cmd`。阅读本机调试提示，同意时输入 `Y` 再按回车，直接回车会取消。

**只在可信的个人电脑上同意调试。** 其他本机程序可能通过调试端口读取或操作 AGY 窗口。请勿共享或转发端口。

<details>
<summary>如何校验下载和确认本机调试权限</summary>

在下载目录打开 PowerShell，按下载方式选一条命令。向导看上方摘要，ZIP 查看清单中同名文件的摘要。

~~~powershell
Get-FileHash -Algorithm SHA256 -LiteralPath .\MorningDew-1.4.7-beta.1-Setup-win-x64.exe
Get-FileHash -Algorithm SHA256 -Path .\MorningDew-1.4.7-beta.1*-win-x64.zip
~~~

向导和安装脚本均未签名。请使用本项目发布页，遵守 Windows 和组织的安全策略。遇到拦截请先核实来源和摘要，无需关闭系统防护或修改全局执行策略。

安装不会开启调试端口。向导和 `Start.cmd` 仅在你同意启动后，为签名有效的 Google 客户端开启随机本机调试端口。完全退出后连接结束。

</details>

## 在双环里设置

- **开屏**　首次默认为 6 秒静音。三语版默认日配，在「提醒开屏 → 配音语言」中切换，想听开屏声音时勾选「播放开屏配音和环境音」。进度圈走满约 3 秒，短暂停留后播放。可选 14 秒、只看双环或关闭，按 `Esc` 跳过。
- **休息**　展开「缪缪的悄悄话」可试听，定时提醒需主动开启。只累计前台工作时间，初始间隔 50 分钟。
- **完成和审批**　打开「任务完成提醒」同时启用两类提示，声音另开。默认仅后台触发，完成提醒默认至少 15 秒，审批无需等待。中配审批轮换三句。审批始终由你确认。
- **工作区**　按需显示剩余额度和输出速度。`Ctrl + Alt + L` 调整布局。在「外观排版」可导入工坊导出的 3840 × 2160 PNG，最大 10 MiB。

## 额度查询可选

通过向导安装的用户，如需导入额度组件，解压上方任意一份 ZIP 取得 `Quota.cmd` 即可，无需再运行 `Install.cmd`。

需要默认位置的桌面端、默认私有数据目录，以及已登录的官方 Google Antigravity CLI 1.6.4 Windows x64。将该版本的 `agy.exe` 放在 `Quota.cmd` 旁边，运行 `Quota.cmd`。工具核对大小、SHA-256 和 Google LLC 签名后才导入。安装包不含 Google 程序或登录信息。

在「工作区」开启「显示剩余额度」后可点「刷新额度」。查询由本机 CLI 发往 Google，账号以 CLI 登录为准。晨露跟随 AGY 明确指定的本机 HTTP 代理端口，支持 IPv4 回环。代理来源冲突时停止查询。横杠表示没有有效读数。

## 升级、换版和卸载

完全退出 AGY 后，用向导选择另一个版本并点「确认换版」，或运行新解压的 `Install.cmd`。两版共用插件位置、壁纸和布局，分别记住声音和定时开关。换版前会备份原插件。

**卸载或还原**　先完全退出 AGY。无论原先用向导还是 ZIP 安装，都可解压上方任意一份 ZIP 取得维护工具。用 `Uninstall.cmd` 将插件移到本地备份，保留设置、导入图和额度组件。确认备份来源可信后，用 `Restore.cmd` 恢复最近的插件备份，设置沿用当前值。

若在同一 Windows 桌面使用「以其他用户身份运行」，原 ZIP 脚本可能把另一账号的 AGY 也判为占用。安装、换版可用向导。使用 ZIP 维护前，请在自己的 Windows 会话操作，或等相关客户端正常退出。

[向导源码及构建说明](agy/release/wizard/README.md) · [两份 ZIP 的制包源码](https://github.com/5942beat-dotcom/LeafVein/tree/d4f8428a23a1fdb6f694f1af50a9013c8f3f312f/agy/release) · GitHub 自动附带的 Source code 对应初版标签，缺少影音资源和本次向导。

[安全与隐私](SECURITY.md) · [反馈问题](https://github.com/5942beat-dotcom/LeafVein/issues) · [源码结构](agy/README.md) · [构建与测试](agy/release/README.md)

## 使用与再分发

[叶脉禁止有偿再分发许可 1.0](https://github.com/5942beat-dotcom/LeafVein/blob/agy-v1.4.7-beta.1/LICENSE) 适用于此版中项目方有权授权并明确采用该许可的晨露新增原创内容。个人与企业均可用于办公、内部部署和承接付费项目。可以研究、修改、免费分享许可范围内的代码和文档。未经相应权利人书面许可，不得转售、付费下载、付费捆绑或作为付费会员权益提供。免费分发须保留版权声明和许可全文，修改版须说明改动，不得冒充原作者或官方。原 [MIT 许可](https://github.com/5942beat-dotcom/LeafVein/blob/agy-v1.4.7-beta.1/legal/leafvein-mit.txt) 继续有效，第三方许可不变。

## 非官方同人与素材

《明日方舟》非官方同人项目。三语开屏和休息提醒使用游戏录音选段，任务完成和审批使用 AI 合成语音，非配音演员本人新录。开屏表演由 Google Flow 辅助制作。角色、美术、标识、音视频和表演独立于代码许可，仅供个人学习与非商业交流。代码许可不授予含这些素材的整包再分发权。署名与声明不能代替再分发授权。[素材来源与权利说明](https://github.com/5942beat-dotcom/LeafVein/blob/agy-v1.4.7-beta.1/THIRD_PARTY_NOTICES.md)

## 如果你使用的是 Codex

<details>
<summary>展开看《叶脉》0.4.0 β3 许可修订版的下载和工作区预览</summary>

以下安装程序面向 Codex。使用 Antigravity 时，请回到本页上方下载晨露安装向导，或选择一份独立 ZIP。

<p>
  <a href="https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.4.0-beta.3-license/LeafVein-0.4.0-beta.3-Voice-win-x64.exe"><img src="docs/voice.svg" width="154" alt="下载三语版 EXE"></a>
  <a href="https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.4.0-beta.3-license/LeafVein-0.4.0-beta.3-win-x64.exe"><img src="docs/download.svg" width="154" alt="下载纯音效版 EXE"></a>
</p>

[Codex 三语 ZIP](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.4.0-beta.3-license/LeafVein-0.4.0-beta.3-Voice-win-x64.zip) · [Codex 音效 ZIP](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.4.0-beta.3-license/LeafVein-0.4.0-beta.3-win-x64.zip) · [Codex 安装指南](https://github.com/5942beat-dotcom/LeafVein/blob/v0.4.0-beta.3-license/docs/guide.md)

![叶脉的暖白工作区](docs/workspace.png)
![叶脉的石墨工作区](docs/workspace-dark.png)

</details>
