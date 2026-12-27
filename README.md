# 晨露 Morning Dew · Antigravity 桌面插件

![晨露 1.4.7 β1 · 缪尔赛思 · 中日英三语配音](agy/docs/cover.png)

博士，今天想听缪尔赛思用哪种语言问好？在工作区点开双环，可以换一段问候，也可以约好休息时间。离开窗口后，任务完成或需要你审批时，她还会提醒你回来看看。

## 下载晨露 · Windows x64

| 版本 | 包含内容 | 下载 |
| --- | --- | --- |
| **三语版** | 中、日、英两段开屏、八句悄悄话和任务语音 | [三语版 ZIP · 118.4 MiB](https://github.com/5942beat-dotcom/LeafVein/releases/download/agy-v1.4.7-beta.1/MorningDew-1.4.7-beta.1-Voice-win-x64.zip) |
| **音效版** | 保留角色画面、环境音、休息字幕和提示音，无人声 | [音效版 ZIP · 40.6 MiB](https://github.com/5942beat-dotcom/LeafVein/releases/download/agy-v1.4.7-beta.1/MorningDew-1.4.7-beta.1-win-x64.zip) |
| **离线工坊** | 只做 4K 壁纸时下载，用浏览器打开 | [Studio-AGY.html · 4.7 MiB](https://github.com/5942beat-dotcom/LeafVein/releases/download/agy-v1.4.7-beta.1/Studio-AGY.html) |

[核对 SHA-256](https://github.com/5942beat-dotcom/LeafVein/releases/download/agy-v1.4.7-beta.1/SHA256SUMS) · [Codex 版《叶脉》](https://github.com/5942beat-dotcom/LeafVein/releases/tag/v0.4.0-beta.3-license) · [晨露 1.4.7 β1 发布页](https://github.com/5942beat-dotcom/LeafVein/releases/tag/agy-v1.4.7-beta.1)

两个 ZIP 二选一。**文件名带 `-Voice` 的是三语版，不带的是纯音效版。** 两版都含工坊、开屏预览和使用说明。GitHub 自动生成的 Source code 缺少影音等安装资源。 仓库根目录的旧版脚本面向 Codex，请使用晨露 ZIP 里的同名工具。

2026-12-27 更新了包名、校验清单和包内说明。插件功能、版本及影音未变，已装 β1 的用户无需重装。旧版安装包直链已更换，请用本页链接下载并核对新摘要。

## 安装和第一次启动

1. 适配 Windows x64 上的 Google Antigravity 桌面版 2.43.1。先安装并打开一次 AGY，使用宿主提供的 Node 环境或兼容的 Node 22。
2. 在下载目录运行下方 PowerShell 命令，用记事本打开 `SHA256SUMS`，核对同名文件的摘要。把 ZIP 全部解压到新的本地目录。打开 `从这里开始.html`，双击 `Check.cmd` 检查环境。
3. 保存工作，从托盘完全退出 AGY。双击 `Install.cmd`，按提示完成安装。请用普通用户权限运行。
4. **原版 AGY 用户**在解压目录双击 `Start.cmd`。阅读本机调试提示，同意后输入 `Y` 并回车，直接回车会取消。每次完全退出 AGY 后，都用这个入口启动。**已有本机调试和代理启动器的用户**请保留原入口，详见下方说明。
5. 登录后在工作区按 `Alt + Shift + D` 或点双环。没有双环时，先到「插件 → 已安装」确认启用「晨露 · 莱茵生命」，再运行 `Check.cmd`。

~~~powershell
Get-FileHash -Algorithm SHA256 -Path .\MorningDew-1.4.7-beta.1*-win-x64.zip
~~~

**仅在可信的个人电脑使用。** `Start.cmd` 直接启动签名有效的 Google 客户端，为本次会话开放随机本机调试端口。其他本机程序也可能借此读取或操作 AGY 窗口。不要共享或转发端口。完全退出后连接结束。自定义代理启动器的参数不会自动带入这个入口，依赖专用代理时，请先确认原入口支持 `--remote-debugging-port=0`。

安装脚本未签名。遇到 Windows 拦截，请核实下载来源和摘要，遵守本机策略，参阅包内《使用说明》。无需关闭系统防护或修改全局执行策略。

## 在双环里设置

- **开屏**　首次默认为 6 秒静音，三语版默认日配。进度圈走满约 3 秒，短暂停留后播放。可选 14 秒、只看双环或关闭，按 `Esc` 跳过。
- **休息**　展开「缪缪的悄悄话」可试听，定时提醒需主动开启。只累计前台工作时间，初始间隔 50 分钟。
- **完成和审批**　打开「任务完成提醒」同时启用两类提示，声音另开。默认仅后台触发，完成提醒默认至少 15 秒，审批无需等待。中配审批轮换三句。审批始终由你确认。
- **工作区**　按需显示剩余额度和输出速度。`Ctrl + Alt + L` 调整布局。在「外观排版」可导入工坊导出的 3840 × 2160 PNG，最大 10 MiB。

## 额度查询可选

需要默认位置的桌面端、默认私有数据目录，以及已登录的官方 Google Antigravity CLI 1.6.4 Windows x64。将该版本的 `agy.exe` 放在 `Quota.cmd` 旁边，运行 `Quota.cmd`。工具核对大小、SHA-256 和 Google LLC 签名后才导入。安装包不含 Google 程序或登录信息。

在「工作区」开启「显示剩余额度」后可点「刷新额度」。查询由本机 CLI 发往 Google，账号以 CLI 登录为准。晨露跟随 AGY 明确指定的本机 HTTP 代理端口，支持 IPv4 回环。代理来源冲突时停止查询。横杠表示没有有效读数。

## 升级、换版和卸载

完全退出 AGY 后，从新解压的目录运行 `Install.cmd` 即可升级或换版。两版共用插件位置、壁纸和布局，分别记住声音和定时开关。`Uninstall.cmd` 将插件移到本地备份，保留设置、导入图和额度组件。确认备份来源后，`Restore.cmd` 可恢复上一次备份的插件文件，设置沿用当前值。

[安全与隐私](https://github.com/5942beat-dotcom/LeafVein/blob/agy-v1.4.7-beta.1/SECURITY.md) · [反馈问题](https://github.com/5942beat-dotcom/LeafVein/issues) · [源码结构](agy/README.md) · [构建与测试](agy/release/README.md)

## 使用与再分发

[叶脉禁止有偿再分发许可 1.0](https://github.com/5942beat-dotcom/LeafVein/blob/agy-v1.4.7-beta.1/LICENSE) 适用于此版中项目方有权授权并明确采用该许可的晨露新增原创内容。个人与企业均可用于办公、内部部署和承接付费项目。可以研究、修改、免费分享许可范围内的代码和文档。未经相应权利人书面许可，不得转售、付费下载、付费捆绑或作为付费会员权益提供。免费分发须保留版权声明和许可全文，修改版须说明改动，不得冒充原作者或官方。原 [MIT 许可](https://github.com/5942beat-dotcom/LeafVein/blob/agy-v1.4.7-beta.1/legal/leafvein-mit.txt) 继续有效，第三方许可不变。

## 非官方同人与素材

《明日方舟》非官方同人项目。三语开屏和休息提醒使用游戏录音选段，任务完成和审批使用 AI 合成语音，非配音演员本人新录。开屏表演由 Google Flow 辅助制作。角色、美术、标识、音视频和表演独立于代码许可，仅供个人学习与非商业交流。代码许可不授予含这些素材的整包再分发权。署名与声明不能代替再分发授权。[素材来源与权利说明](https://github.com/5942beat-dotcom/LeafVein/blob/agy-v1.4.7-beta.1/THIRD_PARTY_NOTICES.md)

## 如果你使用的是 Codex

<details>
<summary>展开看《叶脉》0.4.0 β3 许可修订版的下载和工作区预览</summary>

以下安装程序面向 Codex。使用 Antigravity 时，请回到本页上方下载晨露 ZIP。

<p>
  <a href="https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.4.0-beta.3-license/LeafVein-0.4.0-beta.3-Voice-win-x64.exe"><img src="docs/voice.svg" width="154" alt="下载三语版 EXE"></a>
  <a href="https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.4.0-beta.3-license/LeafVein-0.4.0-beta.3-win-x64.exe"><img src="docs/download.svg" width="154" alt="下载纯音效版 EXE"></a>
</p>

[Codex 三语 ZIP](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.4.0-beta.3-license/LeafVein-0.4.0-beta.3-Voice-win-x64.zip) · [Codex 音效 ZIP](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.4.0-beta.3-license/LeafVein-0.4.0-beta.3-win-x64.zip) · [Codex 安装指南](https://github.com/5942beat-dotcom/LeafVein/blob/v0.4.0-beta.3-license/docs/guide.md)

![叶脉的暖白工作区](docs/workspace.png)
![叶脉的石墨工作区](docs/workspace-dark.png)

</details>
