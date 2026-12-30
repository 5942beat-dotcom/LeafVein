# 晨露 · Antigravity 1.0.2 安装向导

Windows x64。一个离线向导内含 1.0.2 三语版和纯音效版两份 ZIP，安装时只启用所选版本。旧版迁移会先备份插件，保留设置、壁纸和代理配置。首次正式编号的迁移规则见[制包说明](../README.md)。此目录不含成品、第三方美术、影片、录音、用户文件或 Google 程序。

## 使用

1. 使用自己的 Windows 账户，准备 .NET Framework 4.8、Google Antigravity 桌面端和宿主运行环境或 Node 22。适配基线为 Antigravity 2.43.1。先打开一次桌面端。选择版本后可先检查，只有确认安装或换版才会写入插件目录。
2. 需要写入时，先保存工作，从系统托盘退出客户端。向导不会关闭客户端。插件目录为 %USERPROFILE%\.gemini\config\plugins\rhinelab-dew。两版共用这个位置，只保留所选版本生效。
3. 检查通过后点「选择偏好」。开屏、休息、任务、工作区和外观可以逐页选择，也可以直接继续。首次安装点「安装晨露」，升级点「备份并安装」，换版点「确认换版」。同版文件完全一致时，可在客户端退出后点「调整开屏与提醒」，只保存偏好。尚未确认时关闭向导会放弃调整。
4. 安装结束后可以直接关闭。已有代理启动器或调试入口时，按原方式打开客户端。原版用户可单独阅读提示并同意为本次启动打开随机本机调试端口。其他本机程序可能通过此端口访问工作区，只在可信的个人电脑上使用，勿转发端口。向导不替换快捷方式。下次完全退出后，可再次选择已装版本并进入「开始使用」。
5. 登录并进入工作区后，按 Alt + Shift + D 或点击双环。启动检查不读取账号、对话或代理端口值。读取的是运行状态与默认私有目录下的状态记录。就绪记录仅表示插件曾在当前进程挂载面板。页面切换、进程退出和监测超时仍需结合当前窗口检查。
6. 还原和卸载沿用同版 ZIP 中的 Restore.cmd、Uninstall.cmd。壁纸工坊和额度导入也沿用原版 ZIP。恢复的是插件文件，设置与导入图继续保持当前值。旧版若随后保存设置，需复核各版独立开关。

移动插件目录时若遇到文件占用，向导会依次等待 30、90、240 毫秒，最多重试三次。每次重试都重新核对路径和内容，继续安装前还会检查 AGY 是否退出。不会重复写入偏好。若仍提示 P03，请关闭占用插件文件的程序，检查目录权限后再试。遇到回退失败，请保留备份并按向导提示处理。

## 搬家后的目录

如果你用目录联接或目录符号链接迁移了 .gemini、config、plugins 或 Antigravity 所在文件夹，保留原链接即可。向导会显示插件所在盘。点「查看安装位置与备份说明」核对实际目录，只向自己信任的位置安装。完整路径仅在本机详情里显示，向外反馈请使用短码。

- 通常仍备份到 %USERPROFILE%\.gemini\morning-dew-backups。若只有 config 或 plugins 跨盘，备份改放在 plugins\.morning-dew-backups，和插件在同一盘。搬家前留下的旧备份不会自动迁移。请用 1.0.2 的 Restore.cmd 或 Uninstall.cmd。
- 链接必须指向已存在的本机固定磁盘目录。P06 会提示需要检查的位置，例如 .gemini 断链、链接循环或有同名文件。Windows 用户目录本身、插件文件夹 rhinelab-dew 及内部文件、备份目录和 Antigravity.exe 仍要是普通目录或文件。不要删除 .gemini。
- 检查后若搬走了目标目录或修改了链接，请重新检查。遇到占用或受管设备限制，不要关闭系统防护。

## 保护范围

- 检查阶段核对所选嵌入包的 SHA-256、清单、已有文件、目标路径、磁盘空间、桌面端和版本。安装阶段不调用 PowerShell、CMD 或联网下载。只有明确同意本次启动后，原版启动路径才会执行签名通过的桌面程序。用 Windows [WinVerifyTrust](https://learn.microsoft.com/en-us/windows/win32/api/wintrust/nf-wintrust-winverifytrust) 的[缓存模式](https://learn.microsoft.com/en-us/windows/win32/api/wintrust/ns-wintrust-wintrust_data)，从已验证的[签名者](https://learn.microsoft.com/en-us/windows/win32/api/wintrust/nf-wintrust-wthelpergetprovsignerfromchain)读取[证书](https://learn.microsoft.com/en-us/windows/win32/api/wintrust/nf-wintrust-wthelpergetprovcertfromchain)。离线无法确认时停止，不降低系统防护。向导自身未签名。
- 保留 ZIP 使用的互斥锁和备份格式。相同内容直接复用，文件有差异时先在同一磁盘校验暂存副本，再移走原版并写入新版。安装、换版及回退不改代理、登录、快捷方式或其他插件。遇到不支持的目录或更新版本时停止。
- 仅在实际调整偏好后才保存默认私有数据目录中的 settings.json。向导保留未调整的字段，开屏声音、休息提醒与任务提示音按版本分别存放。选择自定义数据目录或无法读取原配置时跳过编辑。插件写入并校验后才在同目录替换配置。S02 表示检查后配置有变，请重新检查。S03 表示无法保存，请检查占用或不调整偏好直接安装。保存失败时，本次安装会尝试回退。还原插件不会还原个人偏好。
- 若目录移动后发生可捕获的错误，尝试回退并核对旧版。遇到冲突保留原备份和后来写入的文件，显示 I07。强制断电或进程被终止没有自动回退保证。遇到中断请保留本次安装位置说明中的备份目录和插件目录，先检查，再决定是否从可信备份恢复。
- 使用 Windows 进程快照中的用户 SID 判断当前账户的 AGY 是否运行，避免混入同一桌面上的其他账户。只查询本账户客户端的代理和调试启动参数，连接状态还须匹配当前会话、进程及时间。若无法取得有效进程快照，提示 H06 并停止写入。原 ZIP 工具在同一桌面用其他凭据运行时，可能因其他账户的客户端而拒绝维护，请在本人的 Windows 会话操作。
- 启动时识别部分代理、调试参数和默认私有目录中已存在的代理标记。不能识别所有未运行的自定义启动器。向导不会迁移或推测代理配置。使用专用入口时请始终沿用原入口。
- 向导不记忆启动同意，不提供修改真实用户目录的命令行参数，也不自动再次拉起。等待连接时可主动停止。欢迎页跳转前也可能短暂收到面板响应，因此向导只确认插件已连接。请登录后在工作区内核对双环。

## 复建

在仓库根目录使用 PowerShell 7、.NET SDK 的 Roslyn、64 位 .NET Framework 4.8、Python 3.11 以上版本、Python Playwright 和本地 Edge。输入均另备，输出目录放在仓库之外。变量 $web 指向已获准使用的三端规范宣传页目录，含 agy.html、visual.css 和画面目录。$packages 指向同一正式版的两份 ZIP、Studio-AGY.html 和对应的 SHA256SUMS 所在目录。$work 指向全新的本地测试目录。

~~~powershell
$ui = 'agy\release\wizard'
$test = 'tests\agy-wizard'
$voice = Join-Path $packages 'MorningDew-1.0.2-Voice-win-x64.zip'
python -X utf8 -B "$ui\artwork.py" $web $voice "$work\art"
& "$ui\build.ps1" -Packages $packages -Artwork "$work\art" -Output "$work\build"
~~~

资源从已定稿的宣传页组件渲染，图标取自原插件。复建时使用与原版一致的文件。构建脚本固定两包摘要，禁止混入其他版本。代码、第三方组件和素材的许可见[项目许可](../../../LICENSE)和[第三方说明](../../../THIRD_PARTY_NOTICES.md)。

## 隔离验证

~~~powershell
& "$test\run.ps1" -Bin "$work\build" -Report "$work\report" -Suite all
python -B -X utf8 "$test\entry.py" "$work\build" "$work\report"
python -B -X utf8 "$test\zip_restore.py" $packages "$work\build" "$work\report"
python -B -X utf8 "$test\read_preferences.py" $packages "$work\report"
python -B -X utf8 tests/agy-overview.py $packages "$work\overview"
python -B -X utf8 "$test\preview.py" "$work\report" "$work\preview.html"
~~~

另用以下命令覆盖搬家后的升级、回退和 ZIP 互通。$previous 指向原版 1.0.0 或 1.0.1 三语 ZIP 所在目录。默认验证 1.0.0，验证 1.0.1 时追加 --from-version 1.0.1，$second 选与临时目录不同的本机固定盘上的测试目录。须使用支持建立目录符号链接的 Windows 测试环境。可选 --cli 传入经核实的官方 CLI 1.6.4，--host 传入签名有效的 Antigravity.exe。测试仅在临时目录复制所需文件，启动操作由模拟函数接管。

~~~powershell
python -X utf8 -B "$test\linked_install.py" $packages "$work\build" $previous $second
~~~

测试程序在构建目录单独编译，交付时只取带 Setup 的 EXE。每次使用全新的报告目录。可通过 DEW_LOCAL_146 和 DEW_LOCAL_147 指定已知摘要的旧本机版 ZIP，也可用 DEW_PUBLIC_VOICE 和 DEW_PUBLIC_FX 指定 1.4.7 β1 的三语版与纯音效版 ZIP。通过 DEW_STABLE_VOICE 与 DEW_STABLE_FX 分别指定 1.0.1 的三语版与纯音效版 ZIP，可验证保留原版别和改换版别时的升级、备份与偏好。缺少时仅跳过对应的旧版迁移用例。状态测试使用本机 Program Files 下已安装的 Node。未找到时跳过对应进程用例。

测试将真实向导程序集指向临时用户目录和模拟宿主。识别本机客户端、签名和进程时只读。入口测试在独立临时 Windows 桌面打开 EXE，核对窗口并关闭，未切换当前桌面。备份互通测试只在新的临时目录执行 ZIP 检查、还原和卸载，模拟桌面端已退出。read_preferences.py 用两份 ZIP 内的配套进程模块回读向导保存的配置，另需 Node。agy-overview.py 在本地 Edge 里复现浮窗、立绘、布局与隐藏状态。预览以 WPF 截图和控件位置演示，不执行安装。测试不会证明真实 Windows 10、带网下载标记的分发、组织策略、账号登录或日常工作区已通过。

## 实机回归要点

用无 AGY 和插件的本地标准用户检查缺少客户端时的提示，再安装并首次打开签名有效的 AGY 2.43.1。使用同一桌面的另一个账户运行 AGY，确认向导仅在当前用户的客户端占用时拦截写入。验证两版安装、同版复用、换版、拒绝启动和同意后启动，核对安装文件与同版 ZIP 清单一致。初次进入欢迎页时应提示完成初始设置。确认快捷方式和未修改的私有设置不变，并核对所选偏好。客户端完全退出后，再用原 ZIP 的 Restore.cmd、Uninstall.cmd、Restore.cmd 检查备份互通。不要将个人账号和登录凭据复制到测试环境。
