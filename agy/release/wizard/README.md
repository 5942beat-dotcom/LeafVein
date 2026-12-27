# 晨露 · Antigravity 1.0.0 安装向导

[Windows x64 下载及校验](https://github.com/5942beat-dotcom/LeafVein/releases/tag/agy-v1.0.0)。一个离线向导内含 1.0.0 三语版和纯音效版两份 ZIP，安装时只启用所选版本。旧版迁移会先备份插件，保留设置、壁纸和代理配置。首次正式编号的迁移规则见[制包说明](../README.md)。此目录不含成品、第三方美术、影片、录音、用户文件或 Google 程序。

## 使用

1. 使用自己的 Windows 账户，准备 .NET Framework 4.8、Google Antigravity 桌面端和宿主运行环境或 Node 22。适配基线为 Antigravity 2.43.1。先打开一次桌面端。选择版本后可先检查，只有确认安装或换版才会写入插件目录。
2. 需要写入时，先保存工作，从系统托盘退出客户端。向导不会关闭客户端。插件目录为 %USERPROFILE%\.gemini\config\plugins\rhinelab-dew。两版共用这个位置，只保留所选版本生效。
3. 安装结束后可以直接关闭。已有代理启动器或调试入口时，按原方式打开客户端。原版用户可单独阅读提示并同意为本次启动打开随机本机调试端口。其他本机程序可能通过此端口访问工作区，只在可信的个人电脑上使用，勿转发端口。向导不替换快捷方式。下次完全退出后，可再次选择已装版本并进入「开始使用」。
4. 登录并进入工作区后，按 Alt + Shift + D 或点击双环。启动检查不读取账号、对话或代理端口值。读取的是运行状态与默认私有目录下的状态记录。就绪记录仅表示插件曾在当前进程挂载面板。页面切换、进程退出和监测超时仍需结合当前窗口检查。
5. 还原和卸载沿用同版 ZIP 中的 Restore.cmd、Uninstall.cmd。壁纸工坊和额度导入也沿用原版 ZIP。恢复的是插件文件，设置与导入图继续保持当前值。旧版若随后保存设置，需复核各版独立开关。

## 保护范围

- 检查阶段核对所选嵌入包的 SHA-256、清单、已有文件、目标路径、磁盘空间、桌面端和版本。安装阶段不调用 PowerShell、CMD 或联网下载。只有明确同意本次启动后，原版启动路径才会执行签名通过的桌面程序。用 Windows [WinVerifyTrust](https://learn.microsoft.com/en-us/windows/win32/api/wintrust/nf-wintrust-winverifytrust) 的[缓存模式](https://learn.microsoft.com/en-us/windows/win32/api/wintrust/ns-wintrust-wintrust_data)，从已验证的[签名者](https://learn.microsoft.com/en-us/windows/win32/api/wintrust/nf-wintrust-wthelpergetprovsignerfromchain)读取[证书](https://learn.microsoft.com/en-us/windows/win32/api/wintrust/nf-wintrust-wthelpergetprovcertfromchain)。离线无法确认时停止，不降低系统防护。向导自身未签名。
- 保留 ZIP 使用的互斥锁和备份格式。相同内容直接复用，文件有差异时先在同一磁盘校验暂存副本，再移走原版并写入新版。安装、换版及回退不处理私有设置、代理、登录、快捷方式或其他插件。遇到不支持的目录或更新版本时停止。
- 若目录移动后发生可捕获的错误，尝试回退并核对旧版。遇到冲突保留原备份和后来写入的文件，显示 I07。强制断电或进程被终止没有自动回退保证。遇到中断请保留 .gemini\morning-dew-backups 和插件目录，先检查，再决定是否从可信备份恢复。
- 使用 Windows 进程快照中的用户 SID 判断当前账户的 AGY 是否运行，避免混入同一桌面上的其他账户。只查询本账户客户端的代理和调试启动参数，连接状态还须匹配当前会话、进程及时间。若无法取得有效进程快照，提示 H06 并停止写入。原 ZIP 工具在同一桌面用其他凭据运行时，可能因其他账户的客户端而拒绝维护，请在本人的 Windows 会话操作。
- 启动时识别部分代理、调试参数和默认私有目录中已存在的代理标记。不能识别所有未运行的自定义启动器。向导不会迁移或推测代理配置。使用专用入口时请始终沿用原入口。
- 向导不记忆启动同意，不提供修改真实用户目录的命令行参数，也不自动再次拉起。等待连接时可主动停止。欢迎页跳转前也可能短暂收到面板响应，因此向导只确认插件已连接。请登录后在工作区内核对双环。

## 复建

在仓库根目录使用 PowerShell 7、.NET SDK 的 Roslyn、64 位 .NET Framework 4.8、Python 3.11 以上版本、Python Playwright 和本地 Edge。输入均另备，输出目录放在仓库之外。变量 $web 指向已获准使用的三端规范宣传页目录，含 agy.html、visual.css 和画面目录。$packages 指向同一正式版的两份 ZIP、Studio-AGY.html 和对应的 SHA256SUMS 所在目录。$work 指向全新的本地测试目录。

~~~powershell
$ui = 'agy\release\wizard'
$test = 'tests\agy-wizard'
$voice = Join-Path $packages 'MorningDew-1.0.0-Voice-win-x64.zip'
python -X utf8 -B "$ui\artwork.py" $web $voice "$work\art"
& "$ui\build.ps1" -Packages $packages -Artwork "$work\art" -Output "$work\build"
~~~

资源从已定稿的宣传页组件渲染，图标取自原插件。复建时使用与原版一致的文件。构建脚本固定两包摘要，禁止混入其他版本。代码、第三方组件和素材的许可见[项目许可](../../../LICENSE)和[第三方说明](../../../THIRD_PARTY_NOTICES.md)。

## 隔离验证

~~~powershell
& "$test\run.ps1" -Bin "$work\build" -Report "$work\report" -Suite all
python -B -X utf8 "$test\entry.py" "$work\build" "$work\report"
python -B -X utf8 "$test\zip_restore.py" $packages "$work\build" "$work\report"
python -B -X utf8 "$test\preview.py" "$work\report" "$work\preview.html"
~~~

测试程序在构建目录单独编译，交付时只取带 Setup 的 EXE。每次使用全新的报告目录。可通过 DEW_LOCAL_146 和 DEW_LOCAL_147 指定已知摘要的旧本机版 ZIP，也可用 DEW_PUBLIC_VOICE 和 DEW_PUBLIC_FX 指定 1.4.7 β1 的三语版与纯音效版 ZIP。缺少时仅跳过对应的旧版迁移用例。状态测试使用本机 Program Files 下已安装的 Node。未找到时跳过对应进程用例。

测试将真实向导程序集指向临时用户目录和模拟宿主。识别本机客户端、签名和进程时只读。入口测试在独立临时 Windows 桌面打开 EXE，核对窗口并关闭，未切换当前桌面。备份互通测试只在新的临时目录执行 ZIP 检查、还原和卸载，模拟桌面端已退出。预览以 WPF 截图和控件位置演示，不执行安装。测试不会证明真实 Windows 10、带网下载标记的分发、组织策略、账号登录或日常工作区已通过。

## 实机回归要点

用无 AGY 和插件的本地标准用户检查缺少客户端时的提示，再安装并首次打开签名有效的 AGY 2.43.1。使用同一桌面的另一个账户运行 AGY，确认向导仅在当前用户的客户端占用时拦截写入。验证两版安装、同版复用、换版、拒绝启动和同意后启动，核对安装文件与同版 ZIP 清单一致。初次进入欢迎页时应提示完成初始设置。确认快捷方式与私有设置不变。客户端完全退出后，再用原 ZIP 的 Restore.cmd、Uninstall.cmd、Restore.cmd 检查备份互通。不要将个人账号和登录凭据复制到测试环境。
