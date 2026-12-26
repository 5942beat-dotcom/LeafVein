<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/cover-dark.png">
    <img src="docs/cover-light.png" width="100%" alt="叶脉 LeafVein · 缪尔赛思与莱茵生命，Codex 桌面主题">
  </picture>
</p>

# 叶脉 · 0.4.0 β3

[**下载三语版 EXE**](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.4.0-beta.3/LeafVein-0.4.0-beta.3-Voice-win-x64.exe)　·　[**下载纯音效版 EXE**](https://github.com/5942beat-dotcom/LeafVein/releases/download/v0.4.0-beta.3/LeafVein-0.4.0-beta.3-win-x64.exe)　·　[两版 ZIP、工坊和校验值](https://github.com/5942beat-dotcom/LeafVein/releases/tag/v0.4.0-beta.3)

三语版提供中、日、英配音和任务提醒。纯音效版保留水声、环境音与休息字幕，在 **双环 → 开屏动效** 开启声音。首次使用默认为浅色，已有外观选择会保留。下面以三语版为例。

适用于 **Windows x64** 和支持 Codex 的 **微软商店版 ChatGPT**。只在可信的个人电脑上使用。

## 第一次打开叶脉

1. **完整退出 ChatGPT。** 等任务完成并保存工作。在任务栏右下角找到 ChatGPT，右键选 **退出**。图标可能收在 **∧** 里。点窗口的 × 可能只是收起窗口。
2. **双击叶脉 EXE。** 下载 ZIP 的话，先右键 **全部解压**，再双击解压后文件夹里的 `Start.cmd`。只需一种方式。
3. **保留「原版工作区（推荐）」并点「确定并打开」。** 额度查询和新建桌面快捷方式都可以留空。已选过模式时可能直接打开。
4. **在对话栏右下角找双环。** 点 **双环 → 提醒开屏 → 配音语言**，选 **中配、日配或英配**。点「缪缪的悄悄话」旁的 **试听** 就能立刻听见。初次使用需单独开启开屏声音、休息和任务完成提醒。

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/welcome-dark.png">
  <img src="docs/welcome-light.png" width="480" alt="欢迎窗默认选中原版工作区，两个可选项都留空，右下角为确定并打开">
</picture>

## 两个可选项怎么选

只想先用主题，两项都可以留空。需要哪项就勾哪项。

- **查询剩余额度**　允许查询这台电脑上 Codex CLI 当前账号的额度，左侧会显示 5 小时和每周剩余量。它可能和窗口账号不同。不勾选也能用主题。以后想撤回授权，请完整退出，再用 `Settings.cmd` 取消勾选并点「确定并保存」。仅收起数字会保留授权。
- **新建桌面快捷方式**　在桌面另建「ChatGPT · 叶脉」，原来的入口照常保留。不勾选时用同一份 EXE 或解压后的 `Start.cmd` 打开。需要时再从双环里的「启动快捷方式 → 管理」新建或移除。

**找回窗口**　再次双击同一份叶脉入口。**修改启动方式**　点欢迎窗的「以后怎么改启动方式？」查看文件夹地址，完整退出后双击该目录里的 `Settings.cmd`。

> **独立窗口** 可能需要重新登录，旧工作区也未必可用。本机其他程序可能通过 `127.0.0.1:9437` 读取或操作页面，请勿转发端口。

[升级或切换版本](docs/guide.md#从旧版升级或切换版本) · [完整使用指南](docs/guide.md) · [核对下载文件](docs/guide.md#核对下载文件) · [安全与隐私](SECURITY.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/workspace-dark.png">
  <img src="docs/workspace.png" alt="叶脉工作区。左侧是双环和示例额度，右侧是缪尔赛思与折伞。">
</picture>

<p align="center"><sub>《明日方舟》非官方同人主题 · 演示数据 · <a href="docs/workspace.png">暖白预览</a> · <a href="docs/workspace-dark.png">石墨预览</a></sub></p>

## 缪缪的悄悄话

博士，我在温室里做了个小实验。同样是五十分钟，等你下班的时候，怎么就比和你一起散步的时候长那么多呢？

在 **右下角双环 → 提醒开屏** 点 **缪缪的悄悄话** 展开，选 **窗内播放 · 散步**，就能先看看字幕出现在哪里。

<img src="docs/first-voice.png" width="358" alt="三语版的配音和提醒设置">

**计时和提醒默认都关着。** 打开 **显示前台计时** 和 **缪缪的悄悄话**，再看左边的 **前台累计**。这里是你在 Codex 里忙了多久，下面是再过多久，我就会来叫你休息，呼呼~

提醒默认每 **50 分钟** 一次。可以[改间隔、调音量，或只开计时](docs/guide.md#缪缪的悄悄话)。离开窗口时会暂停。

对了，我让流形替我留在窗口里了。散步的话……你该不会打算带它去吧？

## 博士，想知道额度还剩多少？看这里就好啦

允许查询后，左上角会显示 **5 小时剩余** 和 **每周剩余**。「—」表示暂时没拿到数据。[怎样开关额度](docs/guide.md#查看额度)

在 **右下角双环 → 工作区** 打开 **输出速度**，就能看 Codex 写得有多快。带 **≈** 的数字是根据最近 3 秒新增的可见文字在本机估算的。测速默认关闭，可以和额度分开用。[分段均速怎么看](docs/guide.md#查看输出速度)

![桌面布局编辑器把数据图层调到 90%，左侧有示例额度、输出速度和前台计时。](docs/layout.png)

想把我的档案挪近一点？点 **双环 → 工作区 → 窗口布局**，拖到喜欢的位置，点 **保存布局**。记得给伞尖留点空哦。[调整大小、透明度和数据位置](docs/guide.md#调整窗口布局)

<details>
<summary>想换成自己的立绘？打开离线工坊</summary>

在当前叶脉目录中用 Edge 或 Chrome 打开 `Studio.html`。

![叶脉离线工坊，左侧预览窗口，右侧编辑立绘和点阵](docs/studio.png)

拖进自己的立绘，调整颜色、位置和衣摆点阵。点 **保存工程** 留一份可编辑文件。导出 4K PNG 后运行 `Apply.cmd` 就能带到桌面，想换回内置明暗双壁纸就运行 `Default.cmd`。[制作自己的主题](docs/guide.md#制作自己的主题)

</details>

## 博士，借我十四秒？

看见杖尖上的那滴流形了吗？我把它拨到玻璃这边来。等水纹散开，你的工作区就露出来了。

[查看开屏选项](docs/first-voice.png)



在 **双环 → 提醒开屏 → 开屏动效** 选 **6 秒** 或 **14 秒**。**开屏声音默认关闭**，想听水声和三语版里的问候，记得打开 **播放声音**。按 <kbd>Esc</kbd> 可以跳过。[预览开屏和调整画幅](docs/guide.md#选择开屏动效)

## 日落了，窗边就暗下来

我这儿的天已经黑了，博士那边呢？在 **叶脉设置 → 外观排版** 里选 **日出日落**，填入你所在的城市，我就能按当地的晨昏帮你调灯啦。初次使用默认 **浅色**。也可以选择 **深色** 或 **跟随 Codex**，已有选择会保留。

[外观与日照设置](docs/guide.md#选择外观)

希望右上角的窗口按钮也跟着变色，可以打开 [同步 Codex 外观](docs/guide.md#选择外观)。它默认关闭，开启后会调整 Codex 的外观设置，可能影响其他窗口。关闭同步或切回 **跟随 Codex** 可恢复之前的设置。

手动选城市就够了。只有你点 **使用当前位置** 并允许后，叶脉才会请求一次定位。[更换或清除地点](docs/guide.md#使用当前位置或手动选址)

<details>
<summary>展开石墨色工作区</summary>

![石墨色工作区，立绘与档案在深色背景上淡入](docs/workspace-dark.png)

</details>

## 下次见面，从哪里开始？

默认[保留上次页面](docs/guide.md#选择启动后的页面)，也可以在 **工作区 → 启动后** 选 **进入新聊天**。喜欢安静一点，可以[关闭切换动效](docs/guide.md#切换对话动效)。

想给温室留个固定入口，点 **双环 → 工作区 → 启动快捷方式 → 管理**，新建 **ChatGPT · 叶脉**。原来的图标照常保留。[管理与还原入口](docs/guide.md#管理启动快捷方式)

点 × 后窗口可能仍在后台。**原版工作区** 使用 ChatGPT 原生托盘退出。`Restore.cmd` 只暂停主题并保留客户端，再次运行 `Start.cmd` 可恢复。**独立窗口** 的 **叶脉 · 独立窗口** 托盘提供唤回和退出选项。[托盘与恢复操作](docs/guide.md#任务栏和系统托盘)

<details>
<summary>博士的伞还在我这里</summary>

你说，等下一场雨再来拿。<br>
我查过了，接下来一星期都是晴天。<br>
……嗯，所以我把温室的喷淋时间调到你下班那会儿啦。

</details>

---

### 许可与致谢

任务完成和审批提醒使用同人台本与 AI 合成语音，非声优本人新录。详见[素材说明](THIRD_PARTY_NOTICES.md)。

LeafVein 自编代码和原创银杏图案采用 [MIT 许可](LICENSE)。感谢 [Codex Dynamic Skin](https://github.com/CCDawn/Codex-Dynamic-Skin) 的桌面适配、[RhineLabUI](https://github.com/LBEILC/RhineLabUI) 的矢量路径与配色参考、[js-tiktoken](https://www.npmjs.com/package/js-tiktoken/v/1.0.21) 的短词表参考，以及 [Antigravity Rhine Theme](https://github.com/soulunamoonyue/antigravity-rhine-theme) 提供的设计参考。[开发说明](docs/development.md)

**游戏原声**　《明日方舟》缪尔赛思，中、日、英三种配音。三语版收录《晨露》的「选中干员 1」与「问候」，另有[八段休息提醒](THIRD_PARTY_NOTICES.md#缪缪的悄悄话)。音效版的开屏使用自制水声、玻璃泛音和环境声，休息提醒只显示字幕。[开屏录音来源](THIRD_PARTY_NOTICES.md#晨露日语录音)

**游戏素材和开屏短片不随代码授权。** 缪尔赛思形象与立绘、莱茵生命及生态科标志、游戏录音和表演等相关权利归上海鹰角网络科技有限公司及相应权利人所有。

本页导览为原创同人文案，项目未经官方背书，仅供个人学习和非商业交流。署名与声明不能代替再分发授权。[第三方声明与素材使用范围](THIRD_PARTY_NOTICES.md)
