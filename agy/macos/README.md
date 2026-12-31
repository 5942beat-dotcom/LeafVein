# 晨露 Morning Dew · Mac 独立预览

本目录收录 [MYGO（Holo325）的 Mac 移植](https://github.com/5942beat-dotcom/LeafVein/pull/10)，基于贡献版 `1.0.1-r3`。主仓修订版 `1.0.2-preview.1` 面向 Apple Silicon，默认导入[晨露 1.0.2](https://github.com/5942beat-dotcom/LeafVein/releases/tag/agy-v1.0.2)，同时支持[晨露 1.0.1](https://github.com/5942beat-dotcom/LeafVein/releases/tag/agy-v1.0.1) 的旧安装与回退。Mac 预览与 Windows 稳定版分开发行。**本次修订还需要在 Apple Silicon 上构建并验收。**

贡献者曾在 MacBook Pro M5、macOS 27.3.1、Antigravity 2.43.1 验证旧版。以下为新修订版的目标环境和验收方法。

- Apple Silicon（arm64），macOS 14.0 及以上。尚未逐版验证，不提供 Intel 构建。
- Google Antigravity 桌面客户端，安装到 `/Applications/Antigravity.app`。安装器只写入用户目录。
- Python 3.11+，Node.js 22+ 且支持原生 WebSocket，可使用兼容的 `agy-node`。源码构建另需 Xcode Command Line Tools 和 Swift 编译器。
- 原生助手和启动器使用本机临时签名（ad hoc），未使用 Apple Developer ID，未公证。遇到 Gatekeeper 提示可核对源码后在本机编译，请保留系统安全防护。

## 主要变化

- 1.0.2 保留上游的草稿和权限状态判断、手动停止、结束后 600 毫秒复查，以及仅后台提醒条件。设置中的试听由面板控制，关闭面板会取消试听。独立播放器负责自动语音提醒。
- 1.0.2 定位助手在原生窗口显示后才报告就绪。允许本次定位后才请求 CoreLocation，返回取整到 0.1 度的位置。也可取消并手动选址。
- 纯音效版按两支影片自检，无需人声目录。三语版要求六支影片和十一条完成及审批语音，单列 48 kHz 双声道 WAV 转换结果。使用系统 `afconvert` 转换时加 650 毫秒前导静音与 250 毫秒尾部静音。缺少 WAV 时可使用原 MP3。
- 支持原移植版的开屏、壁纸、概览避让、系统字体、额度显示与诊断。设置用 `⌥ + ⇧ + D` 打开，布局用 `⌃ + ⌥ + L` 调整。额度查询需要另装可通过签名核验的 Google CLI。
- 安装前检查来源、版型、必需资源、脚本替换目标和生成后的语法。备份按 UTC 时间选取，兼容早期命名。详情见下文。

## 构建和安装

Mac 预览包只含适配代码、原生助手、脚本及说明。它不含上游影音、Google 客户端或账号数据。素材由用户在本机从官方 Windows ZIP 导入，安装器不运行其中的 Windows 程序。

在仓库根目录执行以下命令构建。输出位于 `agy/macos/dist/`。分发前须完成下方真机验收，保留同一次构建的 ZIP 与摘要。

```sh
bash agy/macos/build.sh
(cd agy/macos/dist && shasum -a 256 -c MorningDew-Mac-1.0.2-preview.1-arm64.zip.sha256)
```

保存工作并按 `⌘ + Q` 完全退出 Antigravity。可直接在源码目录运行安装器，也可核对 Mac 预览包摘要后解压，打开 `Install.command` 选择 1 或 2 下载 1.0.2，或选 3 提供本地 ZIP。以下为源码方式的示例命令，按需要选择一条。

```sh
# 安装本地三语版
python3 agy/macos/install.py /path/to/MorningDew-1.0.2-Voice-win-x64.zip

# 将旧安装升级为 1.0.2 纯音效版，使用本地 ZIP
python3 agy/macos/install.py --upgrade /path/to/MorningDew-1.0.2-win-x64.zip

# 下载官方 1.0.2 三语版并升级，纯音效版使用 effects
python3 agy/macos/install.py --upgrade --download voice

# 只更新 Mac 适配，复用原插件和影音，等同于向导选项 0
python3 agy/macos/install.py --upgrade
```

从解压后的安装包运行时，将 `agy/macos/install.py` 换成 `scripts/install.py`。仅更新适配时，1.0.1 插件仍为 1.0.1。要使用新的输入草稿和定位修复，请明确导入 1.0.2。安装器只接受下列 SHA-256 对应的官方 ZIP。

| 官方安装包 | SHA-256 |
| --- | --- |
| `MorningDew-1.0.2-Voice-win-x64.zip` | `4e1c65e32d982914423c1c0437504f53030dee3ba1b7323faa3be4243c4e9287` |
| `MorningDew-1.0.2-win-x64.zip` | `4bf2c5fd841711f066398ada414f969cd7656e4f8ffd37c6eb4b50b3c4dc0255` |
| `MorningDew-1.0.1-Voice-win-x64.zip` | `30f63ce517abc1012e8c6bbd49fd7127a898dc66d196bd95d1d8e996b8bc7f03` |
| `MorningDew-1.0.1-win-x64.zip` | `8b6558823782fa4c68895797d0691fd3faf2fd974c77a0d0ec3e5bb1879c5c59` |

## 使用、诊断和恢复

- 插件放在 `~/.gemini/config/plugins/rhinelab-dew/`。工具与离线工坊放在 `~/.gemini/morning-dew-mac/`，其中 `Check.command` 可检查版型、素材、系统环境与 Sidecar 状态。宿主、运行环境、原生助手或必需文件缺失时会列出问题，完成后续检查后返回非零状态。缺少可选的额度 CLI 或转换后的 WAV 不影响自检通过。
- 使用 `~/Applications/Antigravity · 晨露.app` 或工具目录下的 `Start.command` 启动。确认本次会话开启本机随机调试端口后，进入工作区，在已安装插件中启用晨露。连接使用 `--remote-debugging-address=127.0.0.1 --remote-debugging-port=0`，仅在可信的个人 Mac 上启用，勿对外转发。完全退出客户端后连接结束。
- 个人设置、导入的壁纸、状态及提醒诊断日志 `notification.log` 位于 `~/.gemini/antigravity/sidecar_data/rhinelab-dew/opening/data/`。安装、卸载和还原均保留这个目录。
- 卸载或还原前先按 `⌘ + Q` 退出客户端。工具目录中的 `Uninstall.command` 将插件移到 `~/.gemini/morning-dew-backups/`，保留工具和启动器。`Restore.command` 恢复时间最近的有效插件，当前版本另行备份。恢复范围为插件目录，配套工具保留当前版本。
- 如提示时间冲突，按输出列出的完整备份目录名明确选择。例 `~/.gemini/morning-dew-mac/Restore.command pre-upgrade-20261231-235959-1`。若切换失败，请先检查原插件是否仍在并保留所有备份，按报错中的目录核对后再试，不要手动合并两个版本的文件。

## 测试与真机验收

跨平台测试使用隔离目录。提供四个 ZIP 可覆盖真实导入、升级和还原的文件操作，测试中的原生助手与 WAV 转换使用替身。以下示例假定四包已放在同一目录。

```sh
python3 agy/macos/test_maintenance.py /path/to/MorningDew-1.0.[12]*-win-x64.zip -v
python3 agy/macos/test_notifications.py -v
```

在 Apple Silicon 上另行运行以下测试。每个版型均须核对原生助手握手、看门狗、定位助手自检、资源计数和安装布局。

```sh
python3 agy/macos/test_install.py /path/to/MorningDew-1.0.2-win-x64.zip
python3 agy/macos/test_install.py /path/to/MorningDew-1.0.2-Voice-win-x64.zip
python3 agy/macos/test_notifications.py /path/to/MorningDew-1.0.2-Voice-win-x64.zip -v
```

1. 记录候选提交、Mac 型号、系统及宿主版本、Python、Node、Swift、素材来源、包摘要和临时签名状态。检查预览包中没有影音及个人文件。
2. 在测试用户下拒绝错误包，验证首次安装、升级、卸载、还原和失败重试，核对自定义壁纸与设置逐项保留。
3. 分别取消和同意本机调试端口提示。确认宿主加载、开屏、声音、布局、自定义背景、退出及重启正常。
4. 对两种版型实测前后台提醒、草稿保留、手动停止、免打扰和试听取消。核对三语切换与语音转换，纯音效版应可独立自检。
5. 核对定位窗口的实际显示、拒绝、取消、授权和手动选址，切换对话后不得回填过期结果。记录未通过的项目及复测版本。

## 许可与素材声明

Copyright © 2026 5942beat-dotcom and LeafVein contributors。适配沿用仓库的[叶脉禁止有偿再分发许可 1.0](../../LICENSE)、[历史 MIT 许可](../../legal/leafvein-mit.txt)及[第三方与素材声明](../../THIRD_PARTY_NOTICES.md)。免费分享请保留原作者、许可全文与修改说明，不得有偿分发、付费下载或付费捆绑。

《明日方舟》角色形象、立绘、标识、录音、影片与 AI 合成语音另有权利人。晨露为非官方同人项目，未经 Google 或游戏权利人背书。
