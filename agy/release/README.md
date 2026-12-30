# 晨露 Morning Dew 1.0.2

Windows x64 · Google Antigravity 桌面版。发行分支为 platform/agy，标签方案为 agy-v1.0.2。插件和配套进程均使用 1.0.2，两个版本共用 rhinelab-dew 标识与用户目录。此处只维护源码与测试，不包含录音、影片、壁纸、离线工坊成品、原生播放器或 Google 程序。

[Windows 图形安装向导](wizard/README.md)内嵌两份原始 ZIP，可在同一窗口选版、预设开屏和提醒。两个 ZIP 仍可独立安装。向导的 SHA-256 随发布页单列，原 SHA256SUMS 继续核对两份 ZIP 和离线工坊。

## 发行范围

本版沿用仓库[禁止有偿再分发许可 1.0](../../LICENSE)和[历史 MIT 许可](../../legal/leafvein-mit.txt)。两版都将新许可、第三方与素材声明和历史 MIT 全文放入插件目录。单文件工坊的「版权声明与许可全文」在原工坊说明之前列出这次修订的适用范围。原有的权利和第三方条款继续有效，素材不随代码授权。

## 正式版号与旧版迁移

首个正式版是 1.0.0，标签为 agy-v1.0.0。小幅更新和错误修复递增末位，本次修订为 1.0.2，不再添加测试版后缀。仅修改教程、封面或网页文案时不改变程序版本。

1.4.7 β1 是正式编号启用前的旧版，原标签和安装包继续保留。从 1.0.0 或 1.0.1 可直接备份升级到 1.0.2。对于正式编号以前的版本，向导与 ZIP 沿用 1.0.0 的规则，通过旧版号和配套进程入口文件的摘要，识别已发行的两种 1.4.7 β1 及经核对的 1.4.6、1.4.7 本机版。完全退出客户端，向导点「检查环境」→「选择偏好」→「备份并安装」或在 ZIP 中运行 Install.cmd。旧插件先进入备份，原设置、导入图和代理配置沿用现有目录。使用同包 Restore.cmd 可恢复受信任的旧插件，设置仍按当前值。无法识别的较高版本及后续正式版会被保留。切勿用旧版安装器代替还原工具。

## 本机目录迁移

1.0.2 使用同一份 [LocalPaths.cs](wizard/LocalPaths.cs) 处理图形向导及 ZIP 的安装、换版、检查、启动、备份和还原。支持的目录和跨盘备份位置见[搬家后的目录](wizard/README.md#搬家后的目录)。插件自身、内部文件、备份及签名程序本身保留原限制。安装包请解压在本地普通目录。

解析器逐层检查本地目录，用 [Windows 重解析点接口](https://learn.microsoft.com/en-us/windows/win32/api/winioctl/ni-winioctl-fsctl_get_reparse_point) 读取[链接目标](https://learn.microsoft.com/en-us/windows-hardware/drivers/ddi/ntifs/ns-ntifs-_reparse_data_buffer)，只接受已存在的固定盘目录，最多 16 次跳转。安装时复核链接与目标目录身份，操作期间持有[目录句柄](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-createfilew)。备份和暂存按实际位置选盘。ZIP 的构建器把同一份代码嵌入 setup.ps1，由 Windows PowerShell 5.1 的 Add-Type 加载，向导直接编译进 EXE。若设备策略限制动态编译，使用符合该设备策略的向导，不要关闭防护。

## 本地制作

使用 Node 22 和 Python 3.11 以上版本。从仓库根目录执行以下命令。参数依次为已核验的 1.0.2 本地三语插件目录、无人声开屏目录、工坊单文件和尚不存在的输出目录。所有输入均须由使用者另备，输出父目录已存在，且位于仓库和输入目录之外。音效目录需有 short.mp4 和 full.mp4。

```powershell
python -X utf8 -B agy/release/build.py $localPlugin $effectsMedia $studioFile $releaseDir
```

程序先由 [插件构建器](../build.mjs) 限定源文件及素材，发布脚本再核对构建器返回的文件名和内存摘要。媒体摘要见 [本机素材表](../local-assets.sha256.json) 及 [build.py](build.py)。制包后回读 ZIP 内容，输出两个安装 ZIP、Studio-AGY.html 和 SHA256SUMS。文件名与叶脉采用同一规则，只有三语版带 `-Voice`。为兼容原安装和用户设置，files.json 中的内部版别仍为 Trilingual 和 Effects。使用相同源文件字节和相同 Python、zlib 环境重建。ZIP 校验可查传输错误，不能代替可信的发布来源与代码签名。

- `MorningDew-1.0.2-Voice-win-x64.zip` 提供中、日、英的 6 秒及 14 秒开屏、八句悄悄话和任务提示。新装默认日语。
- `MorningDew-1.0.2-win-x64.zip` 移除影片人声、悄悄话录音与任务录音。保留开屏环境音、八句字幕和两种任务提示音。不会加载用户目录里的任务录音。
- 两版都预设 6 秒静音开屏，定时提醒和任务提醒由使用者主动开启。显示偏好共用，两版的声音开关和定时悄悄话开关分别保存。更早的插件重写设置可能使音效版开关恢复为默认值。若设置文件无法解析，在首次保存时保留原始字节为 settings.json.invalid-*。
- [使用说明模板](guide.txt) 和 [首次使用页](start.html) 填入版本文案后随包交付。安装依赖 Windows PowerShell 5.1，脚本用 RemoteSigned 启动，不写全局执行策略。安装工具可离线工作，组织强制签名时请遵守本机策略。
- Check 读取常见路径的产品与版本信息，不能证明用户已登录、宿主提供了 Node 或插件已在当前工作区显示。安装与卸载不强制存在宿主。版本不同时需在实际工作区检查适配结果。额度组件导入仅用于默认数据目录，独立提供的 Google CLI 1.6.4 Windows x64 要匹配校验值和 Google LLC 签名。

- 发行包的 `Start.cmd` 在 AGY 完全退出后检查插件内容与宿主签名。只在用户输入 `Y` 后启动原版客户端，为本次会话启用本机随机调试端口。自定义代理参数需沿用原启动器。若用户直接启动未开启调试的客户端，配套进程等待有限次数后正常退出。此时 `Check.cmd` 会提示从合适的入口重新启动。

## 验证

在独立临时目录分别解压，两个变量都指向含 Check.cmd 的文件夹。浏览器测试需要 Microsoft Edge 和 Python Playwright。冷启动测试单独运行，避免同时占用渲染资源。

```powershell
node --test tests/agy-*.test.mjs
python -X utf8 -B tests/agy-opening-buffer.py
python -X utf8 -B tests/agy-test-browser.py
python -X utf8 -B tests/agy-release-install.py $releaseDir --cli $officialCli
python -X utf8 -B tests/agy-release-ui.py $tri $triProof
python -X utf8 -B tests/agy-release-ui.py $fx $fxProof
python -X utf8 -B tests/agy-opening-cold.py "$tri/rhinelab-dew"
python -X utf8 -B tests/agy-opening-cold.py "$fx/rhinelab-dew" --effects
```

安装测试的 --cli 参数可选。使用临时用户目录和真实文件系统，模拟宿主已退出或忙碌。仅 Check 和 Quota 经过 CMD 入口。界面测试在独立 Edge 配置中用模拟工作区加载真实 Node 配套进程。它们不代替实际新用户环境的桌面登录、Windows 下载标记、线上额度查询或实机通知验收。测试结果仅供本地核验，不要随包分发临时配置和调试数据。

## 发布前

源码许可和素材分开处理。查阅 [来源](credits.md)、[配音](voices.md) 与 [插件说明](../plugin/README.md)。首次公开分发前须核对各项授权范围、真实下载后安装与卸载、标签对应的提交和最终附件散列。不得将个人配置、项目日志、账号、私有代理、署名外的录音或 CLI 一并打入附件。
