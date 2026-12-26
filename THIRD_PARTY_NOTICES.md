# 第三方声明与素材使用范围

## 晨露 1.4.7 β1 的许可范围

《晨露》是《明日方舟》的非官方同人项目，未经游戏或客户端官方背书。AGY 分支从 `agy-v1.4.7-beta.1` 采用[叶脉禁止有偿再分发许可 1.0](LICENSE)。[叶脉首次采用该许可的提交](https://github.com/5942beat-dotcom/LeafVein/commit/526372ec26c739b8cd359c003169ef7c19e9948a)与晨露标签分别保留。

- **本版新增的原创内容**　项目方有权许可的晨露专用新增代码、文档、制包与测试改动适用新许可。允许个人使用、正常商业工作、研究、修改和免费分享。未经相应权利人书面许可，不得转售、提供付费下载、作为付费会员权益或随付费产品捆绑交付。免费分发须保留版权声明和许可全文，修改版须说明改动，不得冒名。
- **已获 MIT 等许可的部分**　包含原叶脉代码及其可区分的复用部分、原工坊、明确标有其他许可的文件，以及既有许可已涵盖的贡献。原有 MIT 权利（包括销售副本）继续有效。保留[历史 MIT 全文](legal/leafvein-mit.txt)、[LeafVein 原声明](agy/plugin/LICENSE-LeafVein.txt)和[RhineLabUI 许可](agy/plugin/LICENSE-RhineLabUI.txt)。第三方代码、数据和项目方无权另行许可的内容沿用原条款。
- **素材单独处理**　游戏角色、立绘、标识、壁纸、封面、录音、表演、合成语音、音效和影片均不随代码许可授权。免费分发代码的许可不授予分发含有这些素材的整包的权利。素材仅供个人学习与非商业交流。使用或再发布前须自行确认相应权利。署名与声明不能代替再分发授权。

缪尔赛思形象与立绘、莱茵生命及生态科标识、游戏录音、演出和商标等权益归上海鹰角网络科技有限公司及相应权利人。开屏人物表演使用 Google Flow 辅助制作，再与档案阵列、水波和示例工作区合成。片中数值和窗口只作演示。水声、叶片摩擦、玻璃泛音和触屏声由项目用 NumPy 和 SciPy 本地合成。界面提示音由 Web Audio 生成。音效版保留角色画面、环境音、字幕和提示音，没有人声。

[游戏使用许可及服务协议](https://user.hypergryph.com/protocol/plain/ak/service) · [项目完整声明](https://github.com/5942beat-dotcom/LeafVein/blob/agy-v1.4.7-beta.1/THIRD_PARTY_NOTICES.md) · [反馈问题与权利人联系](https://github.com/5942beat-dotcom/LeafVein/issues)。请勿公开私人授权材料、账号或证件。

三语开屏及八组休息提醒的[游戏录音来源](agy/release/voices.md)、11 段同人 AI 任务语音及[插件引用](agy/plugin/README.md)另见对应说明。音效版没有人声。

## 基础项目《叶脉》与 Codex 各版的许可边界

本次许可修订自提交 [526372ec26c7](https://github.com/5942beat-dotcom/LeafVein/commit/526372ec26c739b8cd359c003169ef7c19e9948a) 起生效。原标签 v0.4.0-beta.3 的 MIT 授权继续有效。

[0.4.0 β3 许可修订发行](https://github.com/5942beat-dotcom/LeafVein/releases/tag/v0.4.0-beta.3-license) 首次采用[叶脉禁止有偿再分发许可 1.0](LICENSE)。下列范围同样适用于源码、Windows 包及独立工坊。

- **本次新增的原创部分**　项目方有权许可的新增文档、许可提示、打包和验证代码，以及对这些部分的原创修改，适用新许可。允许正常商业工作，未经相应权利人书面许可不得有偿分发。免费再分发须保留声明和许可全文，修改版须说明修改且不得冒名。
- **已经按 MIT 提供的部分**　包括 [原 β3 源码](https://github.com/5942beat-dotcom/LeafVein/tree/v0.4.0-beta.3) 和[许可变更前的主页提交](https://github.com/5942beat-dotcom/LeafVein/tree/fc77f6e402277afcd79a9dc4bede33ca0293b333)中已依 MIT 授权的代码、文档及原创银杏图案。对相同部分仍可依[原 MIT 全文](legal/leafvein-mit.txt)行使权利，包括销售副本。原许可不会因换标签、重新上传或下架而失效。
- **第三方及其他贡献**　下列组件、许可另列的内容和未取得重新许可权的贡献仍按原许可处理。原文件中的第三方版权声明和许可文本不得改删。缺乏授权依据的内容不由本项目另行授权。
- **另有权利的素材**　游戏角色、立绘、标志、壁纸、示例图、游戏录音、合成语音、音效、开屏短片及相关表演均不由代码许可授权。免费分享软件代码的许可也不能作为分发含这些素材的成品的依据。请分别取得所需授权。独立工坊的「版权声明与许可全文」内嵌适用文本。

## 代码

- [Codex Dynamic Skin v1.10.2](https://github.com/CCDawn/Codex-Dynamic-Skin/tree/v1.10.2) 的 Windows 启动辅助函数、页面适配、样式和主题校验逻辑用于 `engine/`。本项目对独立窗口识别、渲染、额度、运行和退出流程作了修改。Copyright © 2026 Codex Dream Skin Studio contributors。[MIT 全文](legal/engine.txt)。
- [RhineLabUI](https://github.com/LBEILC/RhineLabUI) 的矢量路径用于双环绘制、设置与离线工坊的标志以及开屏遮罩。路径见 `studio/layout-ui.js` 的 `rhineLoops`。Copyright © 2026 LBEILC。[MIT 全文](legal/rhinelab-ui.txt)。路径实现的许可不授予图形所指的商标和游戏美术权利。
- 输出速度估算使用 [js-tiktoken 1.0.21](https://www.npmjs.com/package/js-tiktoken/v/1.0.21) 随附的 `o200k_base` 词表中 1 至 4 个基本汉字的条目。仅保留 5,632 条短词，窗口内不加载第三方分词程序。Copyright © 2022 OpenAI, Shantanu Jain。[上游 MIT 许可](https://github.com/dqbd/tiktoken/blob/main/LICENSE)全文随词表保留在 `studio/leaf-usage.js` 中。
- Windows 包内含未经修改的 [Node.js v24.24.0 for Windows x64](https://nodejs.org/dist/v24.24.0/)。Node.js 及内含组件的版权和许可见 [随附全文](legal/node.txt)。独立 HTML 不含 Node.js。

## 日照与位置

- 离线城市索引 `studio/cities.js` 取自 [public-wheels/china-cities 的制表符数据](https://github.com/public-wheels/china-cities/blob/master/china_cities.txt)。上游说明资料由和风天气提供。Copyright © 2017 Drfish。[MIT 全文](legal/china-cities.txt)。保留名称与上级城市同名的记录，重庆采用渝中坐标，补充部分搜索别名，坐标保留两位小数。
- `studio/solar.js` 按[美国海军天文台的太阳坐标公式](https://aa.usno.navy.mil/faq/sun_approx)和 [NOAA 的日出日落天顶角定义](https://gml.noaa.gov/grad/solcalc/solareqns.PDF)编写。时间为估算值，计算过程不请求在线服务。

## 窗口布局与开屏

布局和设置面板使用浏览器原生控件实现。交互调研参考了 [Penpot 的图层说明](https://help.penpot.app/user-guide/designing/layers/)（[MPL 2.0](https://github.com/penpot/penpot/blob/develop/LICENSE)）、[Moveable](https://github.com/daybrush/moveable)（[MIT](https://github.com/daybrush/moveable/blob/master/LICENSE)）与 [react-rnd](https://github.com/bokuweb/react-rnd)（[MIT](https://github.com/bokuweb/react-rnd/blob/master/LICENSE)），并查阅 W3C 关于[拖动替代操作](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html)和[模态对话框](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)的指导。

播放部分复用了上述 Codex Dynamic Skin 的分块传输逻辑。调研时也核对了 [Video.js 的 Apache 2.0 许可](https://github.com/videojs/video.js/blob/main/LICENSE)和 [FFmpeg 的许可清单](https://github.com/FFmpeg/FFmpeg/blob/master/LICENSE.md)。没有将 Penpot、Moveable、react-rnd、Video.js 或 FFmpeg 的程序、源码或样式放入发行包。

## 《明日方舟》同人主题

“缪尔赛思 · 叶脉 42%”的明暗壁纸、项目封面、使用示例和《晨露》开屏短片使用《明日方舟》的缪尔赛思形象、干员立绘、莱茵生命双环及生态科图形。相关著作权、商标及其他权益归上海鹰角网络科技有限公司及相应权利人所有。壁纸由提供的立绘重新构图、调色和网点处理而成。发行包不含原始立绘文件、游戏字体或客户端。

Windows 同人版的《晨露》短版和完整版由本项目制作。人物表演以提供的立绘为参考，使用 Google Flow 辅助生成，再与档案阵列、水波和工作区示意画面合成。档案阵列和双环绘制参考或改编自上述 RhineLabUI。片内工作区、按钮及标签是画面的一部分，不代表桌面客户端的实际状态。

### 任务通知的合成语音

三语版的任务完成和等待审批提醒使用同人台本与 AI 合成语音，非声优本人新录。录音与游戏原声分开存放，均不在代码许可范围内。请勿将其作为官方配音使用。

### 三语版游戏录音

经典形象与时装版缪尔赛思的中、英游戏录音分别取自 ThiagoVsky 整理的 [普通话语音库](https://github.com/ThiagoVsky/arknights-voice-cn) 和 [英文语音库](https://github.com/ThiagoVsky/arknights-voice-en)。两段《晨露》和八段提醒的条目与下方日配对应，按各自对白重新断句与混音。日配素材沿用原版本。游戏录音及表演归相应权利人所有，不属于项目代码授权。本项目不授予这些录音或表演的再分发许可。

### 《晨露》日语录音

音效版仅使用项目自行合成的水声、玻璃泛音和环境声。三语版的日语选项在两段开屏分别混入以下《明日方舟》游戏日语原声。[八段休息提醒](#缪缪的悄悄话)另用于工作区。角色为缪尔赛思，配音为田村ゆかり。语音取自玩家社区 [PRTS · 缪尔赛思语音记录](https://prts.wiki/w/缪尔赛思/语音记录)。

| 日配影片 | 语音条目 | 资源编号 |
| --- | --- | --- |
| `cinema/short.mp4`（6 秒） | 选中干员 1 | `CN_021` |
| `cinema/full.mp4`（14 秒） | 问候 | `CN_042` |

源码仓库和离线工坊不含影片或游戏录音。游戏语音、录音与表演相关权利归上海鹰角网络科技有限公司及相应权利人所有，**不适用项目代码许可**。

### 缪缪的悄悄话

两个 Windows 包均提供前台计时和八组提醒字幕。音效版不含提醒录音。三语版的日语选项在桌面渲染脚本中嵌入下表所列八段缪尔赛思的游戏日语原声，配音为田村ゆかり。中文提示按选段意译。台词核对及「喝水」音源见 [PRTS 语音记录](https://prts.wiki/w/缪尔赛思/语音记录)。其余选段取自 [ThiagoVsky 整理的日语语音库](https://github.com/ThiagoVsky/arknights-voice-jp)，仅使用录音，没有引入该库的代码。原录音及相关权利同上，嵌入播放不改变授权范围。若在仓库之外制作演示或宣传素材，田村ゆかり的游戏原声、其他音乐及另行合成的旁白讲解均须分别注明来源与权属，且均不适用项目代码许可。

| 提醒 | 语音包 | 游戏资源 |
| --- | --- | --- |
| 喝水、糖果、撑伞、放松、烦恼 | 经典干员 `char_249_mlyss` | `CN_004`、`CN_022`、`CN_029`、`CN_030`、`CN_036` |
| 歇脚、散步、休息 | 时装 `char_249_mlyss_boc#8` | `CN_010`、`CN_036`、`CN_042` |

本项目是非官方同人作品，未获官方背书。上述同人素材用于个人学习与非商业交流。正常工作使用软件的许可不延伸至对这些素材的商业利用。素材即使出现在截图和导出文件中，也不在项目代码许可范围内。署名、免费提供和本声明均不能代替权利人授权。使用或再发布含相关素材的文件之前，请自行确认已取得所需许可。请参阅[鹰角网络游戏使用许可及服务协议](https://user.hypergryph.com/protocol/plain/ak/service)。

版式研究参考了 [Antigravity Rhine Theme](https://github.com/soulunamoonyue/antigravity-rhine-theme/tree/f9c1d631a7ba02542abb90c481380914fd23bd84) 的留白与人物处理，保留[原项目声明](legal/reference-notice.txt)供核对。此处没有打包该项目的启动器、主题代码、音频或截图。其附加条款适用于原项目。

## 产品名称和反馈

ChatGPT、Codex 和 OpenAI 是相应权利人的产品或名称，仅用于说明兼容性。本工具由社区独立制作，与 OpenAI、鹰角网络及上述项目均无隶属或官方合作关系。桌面客户端及账号服务需由用户自行取得并遵守其使用条款。

权利人如有疑问或希望更正、移除内容，请通过 [项目反馈页](https://github.com/5942beat-dotcom/LeafVein/issues) 告知对应文件与诉求。请勿公开账号、证件、邮箱或私人授权材料。
