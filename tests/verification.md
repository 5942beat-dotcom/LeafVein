# 叶脉验包与副本保留

在 Windows 上使用 PowerShell 7.2 或更新版本，先依照项目构建说明准备已锁定的共享核心、Node 和本地素材。日常只要复验两个发行包时，用下面的入口。输入为可信本地编包记录的绝对路径。

~~~powershell
.\tests\verify-editions.ps1 -Recipe $compileJson
~~~

脚本先核对两版输入，按音效版、三语版顺序验包。记录中 options.Effects 与 options.Voice 应包含同版号、各自的 Edition、OneClick、NodeExe、Day、Night、Cinema，三语版还需 Whispers、CompletionAudio、PortraitExpressions、PortraitSpeaking。旧 Output 字段不会复用。未识别的构建参数会报错。

- 每版在 build/checks 下新建独立目录，支持另给 -Output。核对便携版启动器的准备检查、ZIP 内每个文件与展开文件的 SHA-256、独立 Studio 和一键 EXE 内嵌 ZIP。每版成功后仅留 verification.json，含时间、逐文件摘要、检查结果。若第二版失败，第一版的凭据仍在。
- 需要继续跑界面、升级、安装或回放时，调用时加 -Keep。单版也可在原 tools/build.ps1 参数后加 -VerifyOnly 或 -VerifyOnly -Keep。普通构建仍保留完整产物。
- 构建或检查失败时保留现场。仅回收本次已核验的文件，遇到额外文件、链接、所有权标记或内容异常就停止。系统在实际删除阶段拒绝操作时可能已有部分文件回收，应先检查错误和剩余文件。不要用目录名推断其他历史副本可以删除。
- 验包不会启动真实客户端。需要复验回收逻辑、失败保护及普通构建时，用下列命令，其中 Proof 必须是新路径。

~~~powershell
.\tests\build-verification.test.ps1 -NodeExe $nodeExe -Proof $freshProof
~~~

## 隔离工作区测试的收尾

在隔离桌面按开发说明运行 tests/workspace-relay.test.ps1。每轮只处理本次在 TEMP 下创建的随机 LV 目录。两个测试进程依次退出后再收取输出，脚本按文件路径和进程标识等待模拟窗口与监视程序退出。未通过的测试即使上一条外部命令退出码为零也会保留目录。

成功后先按目录标识、路径、链接、数据流和文件名单检查，再取得整组删除权限。遇到短暂共享冲突最多重试约 5 秒。持续占用、陌生文件或链接会报错，不结束占用进程。预检失败时不会开始删除。若系统在实际删除时发生错误，先检查提示的路径与剩余项。不要按 LV 前缀批量清理。

用 Windows PowerShell 5.1 或 PowerShell 7 运行 tests/relay-cleanup.test.ps1 可单独复验临时占用解除、持续占用、目录身份变化、意外文件和目录联接。该测试使用自己的新目录，无需客户端和账号。
