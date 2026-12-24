<p align="center">
  <img src="docs/cover-light.png" width="100%" alt="叶脉 LeafVein · 缪尔赛思与莱茵生命，暖白版 Codex 桌面主题">
</p>

<p align="center">
  <strong>博士，我在温室里做了个小实验。</strong><br>
  同样是五十分钟，等你下班的时候，怎么就比和你一起散步的时候长那么多呢？
</p>

<p align="center">
  <a href="https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.4.0-beta.2/LeafVein-0.4.0-beta.2-win-x64.zip"><img src="docs/download.svg" width="136" alt="下载 Windows x64 音效版"></a>
  <a href="https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.4.0-beta.2-jp/LeafVein-0.4.0-beta.2-JP-win-x64.zip"><img src="docs/voice.svg" width="136" alt="下载 Windows x64 日配版"></a>
  <a href="https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.4.0-beta.2/Studio.html"><img src="docs/workbench.svg" width="125" alt="下载离线工坊 Studio.html"></a>
</p>

<p align="center">
  <sub>Windows x64 · v0.4.0 β2 · 《明日方舟》同人主题</sub><br>
  <sub><a href="https://github.com/5942beat-dotcom/LeafVein/releases">版本说明</a> · <a href="docs/guide.md">使用指南</a> · <a href="docs/guide.md#从旧版升级或切换版本">旧版升级</a> · <a href="docs/guide.md#核对下载文件">下载校验</a> · <a href="THIRD_PARTY_NOTICES.md#晨露日语录音">语音来源</a></sub>
</p>

**叶脉 LeafVein** 是一套给 Windows 版 Codex 用的莱茵生命同人主题。左边留给双环和工作数据，右边是我的档案。至于中间嘛，当然要给博士留够写代码的地方啦。

**想听我叫你去散步，选日配版。** 在办公室不方便出声？音效版也会把同样的话写给你。两个版本都有前台计时，下载一份 ZIP 就好。

| Windows x64 | 《晨露》开屏 | 缪缪的悄悄话 |
| --- | --- | --- |
| [日配版](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.4.0-beta.2-jp/LeafVein-0.4.0-beta.2-JP-win-x64.zip) | 水声与两句游戏日语原声，初次默认 6 秒 | 八段游戏日语原声和中文字幕，音量可调至零 |
| [音效版](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.4.0-beta.2/LeafVein-0.4.0-beta.2-win-x64.zip) | 水滴、玻璃泛音与环境声，初次默认双环描线 | 八组中文字幕，提醒始终无声 |

两个版本都带 6 秒和 14 秒的 4K 开屏、暖白与石墨壁纸、开屏预览页和离线工坊。**首次使用时，开屏声音、定时提醒和前台计时都默认关闭。** 开屏设置随版本切换保留，两版的提醒和计时开关各自记忆。

![叶脉暖白工作区。左侧是双环和示例额度，右侧是缪尔赛思与折伞。](docs/workspace.png)

<p align="center"><sub>暖白 42% · 离线工坊示意，使用示例数据 · <a href="docs/workspace-dark.png">看看关灯以后的温室</a></sub></p>

## 第一次来，先从这里进

- **用上主题**　确认装有[兼容的微软商店版客户端](docs/guide.md#开始之前)。[核对 SHA256SUMS](docs/guide.md#核对下载文件)，完整解压 ZIP，双击 `Start.cmd`。初次启动可以拒绝查询额度，提醒和计时照常可用。
- **先看开屏**　解压后用 Edge 或 Chrome 打开 `开屏预览.html`。勾选 **播放声音**，点画面就能试播两种时长，不用登录。
- **只想调壁纸**　单独下载 [Studio.html](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.4.0-beta.2/Studio.html)，离线打开即可。工坊能调整排版和双环动效，开屏短片、实时数据和提醒在桌面版里。

> [!IMPORTANT]
> 桌面模式会打开独立窗口并监听本机调试端口 `127.0.0.1:9437`。本机其他程序可能读取或操作窗口，请仅在可信个人电脑上使用，不要转发端口。保存工作后请从 ChatGPT 原生托盘菜单退出。`Restore.cmd` 可检查异常残留，`Settings.cmd` 可停用额度查询，`Default.cmd` 用来恢复内置壁纸。[安全与隐私](SECURITY.md)

从 **0.3** 或 **0.4.0 β1** 升级，请先[还原旧快捷方式并从原生托盘退出](docs/guide.md#从旧版升级或切换版本)，再把新版解压到新目录。

## 缪缪的悄悄话

博士，刚才说的「写完这一行就休息」，你是不是把整份文件都算成一行啦？

点 **右下角双环 → 工作区 → 缪缪的悄悄话**。先点名称展开，选 **窗内播放 · 散步**，我就来邀你啦。音效版点 **窗内预览 · 散步**。不用先开定时提醒，也不用等五十分钟。

![两版设置对照。日配版有试听和独立音量，音效版有无声预览。右侧「散步」的两行字幕位于生态科上方。](docs/whispers.png)

打开 **显示前台计时**，再看左边的 **前台累计**。这里是你在 Codex 里忙了多久，下面是再过多久，我就会来叫你休息，呼呼~

- **只想计时**　单开「显示前台计时」就好。定时提醒关着时，第二行会写「提醒已关」。
- **想让我来叫你**　打开「缪缪的悄悄话」右侧开关。初始间隔是 **50 分钟**，也能选 30、45、60 或 90 分钟。日配版的提醒音量初始为 **35%**，与开屏分开调，拖到最左就只留字幕。
- **临时离开**　切到后台、开启专注模式或空闲 3 分钟会暂停。连续 10 分钟没操作，下一次提醒重新倒计时，前台累计保留。分屏时放不下档案，我就把字挪到双环旁边。[计时与字幕说明](docs/guide.md#缪缪的悄悄话)

对了，我让流形替我留在窗口里了。散步的话……你该不会打算带它去吧？

## 博士，想知道额度还剩多少？看这里就好啦

左上角双环下面，第一行是 **5 小时剩余**，第二行是 **每周剩余**。看到「—」先别急，表示这项数据暂时没拿到。[额度从哪里来](docs/guide.md#查看额度)

想看看 Codex 这几秒写得有多快？在 **右下角双环 → 工作区** 打开 **输出速度**。测速默认关闭，可以和 **剩余额度** 分开用。带 **≈** 的数值是根据当前对话里助手新增的可见文字，在本机估算的近 3 秒输出速度。收到用量通知后会显示 **分段均速**，等工具执行时还能回看 **上段均速**。[如何读懂 t/s](docs/guide.md#查看输出速度)

![桌面布局编辑器把数据图层调到 90%，左侧有示例额度、输出速度和前台计时。](docs/layout.png)

按 <kbd>Ctrl</kbd> + <kbd>Alt</kbd> + <kbd>L</kbd> 打开 **窗口布局**。勾着 **标志与数据一起移动**，把双环往上拖，数字也会跟上去。再选 **数据**，把大小调到 90%，双环就乖乖留在原处啦。桌面版的额度、速度和计时在同一层，离线工坊里这一层叫 **额度**。

想把我的档案挪近一点？拖动 **档案** 的角点可以等比缩放，记得给伞尖留点位置哦。满意了点 **保存布局**，随时都能 **恢复默认**。需要专心读代码就打开 **专注模式**。[布局与恢复](docs/guide.md#调整窗口布局)

<details>
<summary>想换成自己的立绘？打开离线工坊</summary>

![叶脉离线工坊，左侧预览窗口，右侧编辑立绘和点阵](docs/studio.png)

拖进自己的立绘，调整颜色、位置和衣摆点阵。点 **保存工程** 留一份可编辑文件。导出 4K PNG 后运行 `Apply.cmd` 就能带到桌面，想换回内置明暗双壁纸就运行 `Default.cmd`。[制作自己的主题](docs/guide.md#制作自己的主题)

</details>

## 博士，借我十四秒？

看见杖尖上的那滴流形了吗？我把它拨到玻璃这边来。等水纹散开，你的工作区就露出来了。

![晨露开屏实帧。缪尔赛思敬礼、拨动流形，水波展开工作区。右侧为包含额度与速度开关的叶脉设置。](docs/settings.png)

<p align="center"><sub>《晨露》正片截帧与叶脉设置并排展示　·　3840 × 2160　·　30 帧/秒</sub></p>

赶时间就选 **6 秒**，从眨眼敬礼开始；想多待一会儿，选 **14 秒**，从档案阵列看起。短片播放时 Codex 同步恢复工作区，壁纸就位后，左上角的双环再慢慢描出来。

想听水声，记得点 **右下角双环 → 开屏动效**，选 **6 秒** 或 **14 秒**，打开 **播放声音**。播放时按 <kbd>M</kbd> 只切换这一次的声音，按 <kbd>Esc</kbd> 立刻跳过。想直接写代码，也可以只留 **双环**，或把开屏 **关闭**。[画幅与转场](docs/guide.md#选择开屏动效)

## 日落了，窗边就暗下来

我这儿的天已经黑了，博士那边呢？在 **叶脉设置 → 外观** 里选 **日出日落**，填入你所在的城市，我就能按当地的晨昏帮你调灯啦。默认 **跟随 Codex**，也可以固定浅色或深色。

![同一示例城市的日出日落模式，暖白和石墨两套叶脉菜单](docs/appearance.png)

手动选城市就够了。想用 **当前位置**，请在 Windows「叶脉定位」窗口里点 **允许本次定位**。这时才会请求一次位置，只保留到 0.1°。没看到确认窗可按 <kbd>Alt</kbd> + <kbd>Tab</kbd> 切换。点 **不用定位** 不会修改之前的地点，之后也能[更换或清除](docs/guide.md#使用当前位置或手动选址)。图中地点和时间仅作演示。

<details>
<summary>展开石墨色工作区</summary>

![石墨色工作区，立绘与档案在深色背景上淡入](docs/workspace-dark.png)

</details>

## 下次见面，从哪里开始？

默认[保留上次页面](docs/guide.md#选择启动后的页面)。如果在 **工作区 → 启动后** 选 **进入新聊天**，完整退出后下次打开就会落到空白聊天页（遇到草稿或弹窗会乖乖留原页）。切换对话时，上沿的琥珀色细线只掠过一次，想让它安静下来可以单独[关闭切换动效](docs/guide.md#切换对话动效)。

想给温室留个固定入口，点 **启动快捷方式 → 管理**（或运行 `Shortcut.cmd`），在 Windows 确认窗里新建 **ChatGPT · 叶脉**，原版图标照常保留。若选择替换已有快捷方式，移动或删除目录前请先[还原入口](docs/guide.md#管理启动快捷方式)。

点 × 会沿用 ChatGPT 的原生关闭设置，独立窗口不承诺接管原版客户端的全部通知。需要完整退出时，请保存内容并从[原生托盘菜单](docs/guide.md#任务栏和系统托盘)选择 **退出**。

<details>
<summary>博士的伞还在我这里</summary>

你说，等下一场雨再来拿。<br>
我查过了，接下来一星期都是晴天。<br>
……嗯，所以我把温室的喷淋时间调到你下班那会儿啦。

</details>

---

### 许可与致谢

LeafVein 自编代码和原创银杏图案采用 [MIT 许可](LICENSE)。感谢 [Codex Dynamic Skin](https://github.com/CCDawn/Codex-Dynamic-Skin) 的桌面适配、[RhineLabUI](https://github.com/LBEILC/RhineLabUI) 的矢量路径与配色参考、[js-tiktoken](https://www.npmjs.com/package/js-tiktoken/v/1.0.21) 的短词表参考，以及 [Antigravity Rhine Theme](https://github.com/soulunamoonyue/antigravity-rhine-theme) 提供的设计参考。[开发说明](docs/development.md)

**游戏日语原声**　《明日方舟》缪尔赛思，配音田村ゆかり。日配版收录《晨露》的「选中干员 1」与「问候」，另有[八段休息提醒](THIRD_PARTY_NOTICES.md#缪缪的悄悄话)。音效版的开屏使用自制水声、玻璃泛音和环境声，休息提醒只显示字幕。[开屏录音来源](THIRD_PARTY_NOTICES.md#晨露日语录音)

**游戏素材和开屏短片不随代码授权。** 缪尔赛思形象与立绘、莱茵生命及生态科标志、游戏录音和表演等相关权利归上海鹰角网络科技有限公司及相应权利人所有。

本页导览为原创同人文案，项目未经官方背书，仅供个人学习和非商业交流。署名与声明不能代替再分发授权。[第三方声明与素材使用范围](THIRD_PARTY_NOTICES.md)
