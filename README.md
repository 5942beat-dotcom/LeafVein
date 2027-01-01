<p align="center">
  <img src="docs/cover-light.png" width="100%" alt="叶脉 LeafVein · 缪尔赛思与莱茵生命，Windows 版 Codex 桌面主题">
</p>

<p align="center">
  <strong>叶脉 · Codex · 0.5.3</strong><br>
  适配 Dot 与长会话切换，改进额度读取，三语版新增立绘水波<br>
  Windows x64　·　需要支持 Codex 的微软商店版 ChatGPT
</p>

<p align="center">
  <a href="https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.5.3/LeafVein-0.5.3-Voice-win-x64.exe"><img src="docs/voice.svg" width="154" alt="下载三语版 EXE"></a>
  <a href="https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.5.3/LeafVein-0.5.3-win-x64.exe"><img src="docs/download.svg" width="154" alt="下载纯音效版 EXE"></a>
  <a href="https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.5.3/Studio.html"><img src="docs/workbench.svg" width="134" alt="下载离线工坊 Studio.html"></a>
</p>

<p align="center">
  <a href="https://github.com/5942beat-dotcom/LeafVein/releases/tag/v0.5.3">版本说明</a> · <a href="https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.5.3/SHA256SUMS">SHA-256 校验值</a> · <a href="docs/guide.md#核对下载文件">怎么核对</a><br>
  <a href="https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.5.3/LeafVein-0.5.3-Voice-win-x64.zip">三语版 ZIP</a> · <a href="https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.5.3/LeafVein-0.5.3-win-x64.zip">纯音效版 ZIP</a> · <a href="docs/guide.md#从旧版升级或切换版本">旧版升级与恢复</a>
</p>

**叶脉 LeafVein** 是给 Windows 版 Codex 做的《明日方舟》莱茵生命同人主题。左边放额度和计时，右边是缪尔赛思的档案。中间嘛，当然要留给博士写代码啦。

[第二期正片](https://www.bilibili.com/video/BV19oSEzSEVA/) · [第一期](https://www.bilibili.com/video/BV1SsS8z3E7o/) · [使用指南](docs/guide.md) · [反馈问题](https://github.com/5942beat-dotcom/LeafVein/issues) · [许可范围](#许可与致谢)

## 0.5.3 更新了什么？

- **切换会话时更容易看清进度。** 适配 Dot 主聊天和侧栏。首次打开长会话时，阅读区会在等待正文的间隙显示提示，看到首批正文后提示消失。连续切换时减少重复排版和页面检查。
- **切换动效随操作停止。** 切换时文字短暂淡入，滚动或开始交互会打断动效。代码高亮、输入框和侧栏保留原色。开屏影片、菜单和立绘的过渡也做了调整。
- **改进 Windows 额度读取和窗口唤回。** 遇到受保护的商店目录时复核应用登记和实际路径。仅在启动遭拒且找到内容一致的本地组件时重试一次。关闭查询后仍能单独使用主题和输出测速。连续打开快捷方式时，减少请求文件短暂占用造成的唤回失败。
- **三语版减少子任务误报。** 识别更多子任务和恢复后的会话关系，减少主任务还没结束就播报完成的情况。子任务请求审批时仍会提醒。
- **三语版可以给立绘加上水波。** 在右下角双环的 **声音 → 互动与提醒** 中，保持 **点击立绘播放语音** 开启，再打开 **立绘水波反馈**。点 **完成** 后轻点自带立绘，落点会泛起两圈水波。水波默认关闭，提醒音量为零时也能看见。

### 试试连点彩蛋

用三语版的自带壁纸，单击右侧的缪尔赛思能听到一句悄悄话。10 秒内点中三次触发彩蛋，之后不限时，每两下换一句，十句循环。把「双环 → 声音 → 按场景设置 → 点击立绘」选为日语，提醒音量调到零以上即可听到十句日配。中配和英配的连点彩蛋只显示字幕。打开设置会结束这一轮。

## 从 0.5.0、0.5.1 或 0.5.2 更新

点右下角的双环。三语版进 **工具 → 检查更新**，纯音效版向下滚动到 **检查更新**。看到 **0.5.3** 和对应版型，确认后再下载。默认下次启动生效，也可以保存工作后选「立即重启」。程序会核对签名，无需自己配置密钥。

## 从 0.4.3 升到 0.5.3

1. **保留旧版，下载新版。** 选与原来相同的版型。三语版的文件名带 `-Voice-`。保留旧 EXE、程序目录和个人资料，ZIP 请在新目录完整解压。
2. **保存工作，从托盘退出 ChatGPT。** 点窗口的 × 可能只会把窗口收起来。
3. **第一次直接打开新文件。** 双击 0.5.3 的 EXE，或运行新目录中的 `Start.cmd`。需要选择时，沿用之前的「原版工作区」或「独立窗口」。
4. **核对快捷方式。** 看到「迁移旧版入口」后，勾选要沿用的项目，核对新目标，再点「确认迁移」。叶脉会先备份。没有列出的自建或改动过的入口，请先用新文件启动。

| 右下角双环 | 更新旧版快捷方式 | 检查后续更新 |
| --- | --- | --- |
| 三语版 | 工具 → 更新旧版快捷方式 | 工具 → 检查更新 |
| 纯音效版 | 向下滚动 → 更新旧版快捷方式 | 向下滚动 → 检查更新 |

![叶脉 暖白工作区。左侧是示例额度，首屏问候在上，输入框在底部。](docs/workspace.png)

<p align="center"><sub>三语版隔离演示 · 会话、项目与额度均为示例 · <a href="docs/workspace-dark.png">石墨色工作区</a></sub></p>

## 第一次用，选哪一份？

- **[三语版 EXE](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.5.3/LeafVein-0.5.3-Voice-win-x64.exe)**　中、日、英三种配音。开屏、点击立绘、休息、任务完成和等待审批可以分别选语言，初次默认日配。
- **[纯音效版 EXE](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.5.3/LeafVein-0.5.3-win-x64.exe)**　短片有水滴、玻璃泛音与环境声，休息提醒只显示字幕，没有角色语音。
- **[离线工坊](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.5.3/Studio.html)**　只想做壁纸，可以单独下载，用 Edge 或 Chrome 打开。两份 Windows 包里也有工坊。

同一版的 EXE 和 ZIP 选一个就够了。想把更新后的程序随文件夹带走，选 ZIP。两版都带 6 秒与 14 秒的 4K 开屏、暖白和石墨壁纸，初次使用默认浅色。

装好[兼容的商店版 ChatGPT](docs/guide.md#开始之前)，保存工作，从系统托盘完整退出 ChatGPT。双击下载的 EXE，或把 ZIP 全部解压后打开 `Start.cmd`。新用户可以保留 **原版工作区（推荐）**，点 **下一步** 选开屏和偏好，再点 **确定并打开**。已选过启动方式时可能直接进入工作区。

<p align="center"><img src="docs/welcome-light.png" width="465" alt="欢迎窗，查询额度和新建桌面快捷方式都可不选"></p>

**两个勾都可以留空。**「查询剩余额度」读取本机 Codex CLI 当前账号，可能与窗口账号不同。「新建桌面快捷方式」会另建「ChatGPT · 叶脉」。要重新选择启动方式，完整退出后打开[程序目录](docs/guide.md#找到程序文件)里的 `Settings.cmd`。

> 只在可信的个人电脑使用。原版工作区沿用官方客户端资料与托盘。独立窗口有独立资料，可能需要重新登录。本机其他程序可能通过 `127.0.0.1:9437` 操作独立窗口，请勿转发该端口。[启动方式](docs/guide.md#选择启动模式) · [安全与隐私](SECURITY.md)

## 重构后的工作区怎么用？

**把窗口关了，刚才那句话还没写完。** 如果 ChatGPT 仍在托盘，双击原来的叶脉快捷方式可以唤回原窗口。原版工作区的托盘唤回目前适配 Codex Desktop `26.1218.102019`。若客户端版本不同或无法确定原窗口，请从 ChatGPT 托盘打开。[托盘与退出](docs/guide.md#任务栏和系统托盘)

**开屏用日语，任务完成用中文，审批用英语。** 在三语版点 **双环 → 声音**，分别选开屏和日常配音。展开 **按场景设置**，点小三角可以试听。选语言不会自动打开声音。任务与审批提醒默认关闭，启用后，完成提醒默认要求在后台且任务满 15 秒。[分场景配音](docs/guide.md#切换配音) · [开屏动效](docs/guide.md#选择开屏动效) · [任务与审批](docs/guide.md#任务完成和审批提醒)

<p align="center">
  <img src="docs/first-voice.png" width="340" alt="三语版声音页，开屏拨到日配，完成用中配，审批用英配">
  <img src="docs/tools-050.png" width="340" alt="三语版工具页，有快捷方式、偏好复制、检查更新和诊断">
</p>

**点一下缪缪。** 三语版使用内置壁纸时，单击右侧的立绘可以听一句悄悄话。10 秒内点中三次会触发彩蛋。之后慢慢看，每两下换一句。想单独选日配，打开 **双环 → 声音 → 按场景设置 → 点击立绘**。打开设置会结束这一轮。[立绘互动](docs/guide.md#轻点缪缪) · [休息提醒](docs/guide.md#缪缪的悄悄话)

**见面时换一句问候。** 点新聊天页的问候文字，可按时段、节日或节气随机，也能自己写、固定一句或隐藏。输入框仍在下方。[首屏问候](docs/guide.md#首屏问候)

**左上角的额度有三种样式。** 允许查询后，把鼠标移到额度上，就能切换分格环、连续环或原版条形。也可以在双环里选。环心优先显示 5 小时剩余，缺少该周期时显示每周剩余。两项都没拿到时显示「—」。[查看额度](docs/guide.md#查看额度) · [输出速度](docs/guide.md#查看输出速度)

**叶脉和晨露共用一套核心，各自保存设置。** 两端都支持偏好复制时，打开「向晨露复制偏好」，选好目标和要带过去的设置。接收端确认后才会生效，没开时留到下次打开。账号、对话、位置、文件和查询授权各自保留。使用叶脉不需要安装晨露。

**遇到问题。** 在「诊断与反馈」里一键复制摘要，或导出脱敏诊断包。请先自行检查，再按需附在 [Issue](https://github.com/5942beat-dotcom/LeafVein/issues) 中。Windows 10 22H2 仍待真机完整验证。[常见问题](docs/guide.md#常见问题)

<details>
<summary>工作区布局、配色和离线工坊</summary>

用「窗口布局」调整位置、缩放和透明度，再点「保存布局」。[布局说明](docs/guide.md#调整窗口布局)

![示例工作区中的布局调整](docs/layout.png)

可选浅色、深色、跟随 Codex 或日出日落。手动选城市就能按当地晨昏切换。三语版的「同步 Codex 外观」默认关闭，启用后可能影响其他窗口。[外观与位置](docs/guide.md#选择外观)

![离线工坊](docs/studio.png)

用 Edge 或 Chrome 打开 `Studio.html`，拖进自己的立绘，调整位置和点阵，点「保存工程」保留可编辑文件。导出 4K PNG 后运行 `Apply.cmd` 应用。用 `Default.cmd` 换回内置壁纸。[制作自己的主题](docs/guide.md#制作自己的主题)

</details>

<details>
<summary>展开石墨色工作区</summary>

![叶脉 石墨色工作区](docs/workspace-dark.png)

</details>

<details>
<summary>博士的伞还在我这里</summary>

你说，等下一场雨再来拿。<br>
我查过了，接下来一星期都是晴天。<br>
……嗯，所以我把温室的喷淋时间调到你下班那会儿啦。

</details>

---

### 源码与使用说明

Windows 版构建使用 `core.lock` 固定的 `6db64b23` 核心。另有独立的 [Mac 预览版源码与说明](macos/README.md)，不包含在 Windows 安装包内。

[0.5.3 源码](https://github.com/5942beat-dotcom/LeafVein/tree/v0.5.3) · [0.5.3 配套核心源码](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.5.3/LeafVein-0.5.3-core-6db64b23.zip) · [离线导入](docs/core.md) · [构建说明](docs/development.md) · [全部版本](https://github.com/5942beat-dotcom/LeafVein/releases)

### 许可与致谢

β3 的许可修订自提交 [526372ec26c7](https://github.com/5942beat-dotcom/LeafVein/commit/526372ec26c739b8cd359c003169ef7c19e9948a) 起生效。原标签 v0.4.0-beta.3 的 MIT 授权继续有效。

任务完成、审批提醒和十句彩蛋日配使用同人台本与 AI 合成语音，非声优本人新录。详见[任务语音说明](https://github.com/5942beat-dotcom/LeafVein/blob/v0.5.3/THIRD_PARTY_NOTICES.md#任务通知的合成语音)。

**源码公开，免费使用。** 自 0.4.0 β3 许可修订发行起，项目方有权授权并明确采用[禁止有偿再分发许可](LICENSE)的原创内容，可用于个人、办公和商业工作，也可复制、研究、修改和免费分享。未经相应权利人书面许可，不得转售、提供付费下载、纳入付费会员权益或付费捆绑。免费分发须保留版权声明和许可全文，修改版要说明改动，不得冒充原作者或官方。

此前按 [MIT](legal/leafvein-mit.txt) 合法取得的代码和原创银杏图案仍可依原条款使用及出售，重新上传或打包不改变这些权利。第三方代码保留原许可。游戏美术、标志、录音、合成语音和开屏短片等另计，不能据此分发含这些素材的整包。

感谢 [Codex Dynamic Skin](https://github.com/CCDawn/Codex-Dynamic-Skin) 的桌面适配、[RhineLabUI](https://github.com/LBEILC/RhineLabUI) 的矢量路径与配色参考、[js-tiktoken](https://www.npmjs.com/package/js-tiktoken/v/1.0.21) 的短词表参考，以及 [Antigravity Rhine Theme](https://github.com/soulunamoonyue/antigravity-rhine-theme) 提供的设计参考。

**游戏原声**　《明日方舟》缪尔赛思，中、日、英三种配音。三语版收录《晨露》的「选中干员 1」与「问候」，另有[八段休息提醒](https://github.com/5942beat-dotcom/LeafVein/blob/v0.5.3/THIRD_PARTY_NOTICES.md#缪缪的悄悄话)。纯音效版的开屏使用自制水声、玻璃泛音和环境声，休息提醒只显示字幕。[三语录音来源](https://github.com/5942beat-dotcom/LeafVein/blob/v0.5.3/THIRD_PARTY_NOTICES.md#三语版游戏录音)

**游戏素材和开屏短片不随代码授权。** 缪尔赛思形象与立绘、莱茵生命及生态科标志、游戏录音和表演等相关权利归上海鹰角网络科技有限公司及相应权利人所有。

本页导览为原创同人文案，项目未经官方背书。署名与声明不能代替再分发授权。[第三方声明与素材使用范围](https://github.com/5942beat-dotcom/LeafVein/blob/v0.5.3/THIRD_PARTY_NOTICES.md)
