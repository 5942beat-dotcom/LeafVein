# 叶脉发行端的更新签名

三语版从「双环 → 工具 → 检查更新」直接访问 GitHub Releases。纯音效版的「检查更新」在双环菜单下方。客户端和四种安装文件只使用公钥。签名由发行人本机生成，不需要在 GitHub 添加令牌或私钥。这里只处理应用更新，Windows 的程序签名另行管理。

## 首次接入及备份

在可信的 Windows 电脑上用 PowerShell 7.2 或以上版本操作。保持源码与依赖来自已经核实的提交。当前发行端使用本机当前用户的 Microsoft Software Key Storage Provider，密钥名为 `LeafVein.Codex.Updates.v1`，仅用于 RSA-3072 签名，允许加密导出。`tools/LeafVein.UpdateKey.xml` 原始文件的 SHA-256 为 `ECDCA2D233E52490377AC36BD3A94CAE681252438F64337DD51377C2FD7C8E84`。请把这个指纹独立保存，特别是在换电脑之前。

在源码根目录运行。先核对公钥，再选择不在 Git 目录内的本地离线介质，确保目标文件尚不存在。下例中的盘符和目录请按实际位置填写。

```powershell
.\tools\release\UpdateKey.ps1 -Action Check
$backup = 'X:\离线备份\LeafVein-Codex-v1.p8'
.\tools\release\UpdateKey.ps1 -Action Backup -BackupFile $backup
.\tools\release\UpdateKey.ps1 -Action VerifyBackup -BackupFile $backup
```

输入框仅在本机出现。使用密码管理器生成独立长密码，密码与加密文件分开保管。备份使用加密的 PKCS#8，写入后会读回并验证签名能力。请在首次公开发行、迁移账户或重装 Windows 前完成备份。更换机器后可以用下文的 `-BackupFile` 签名，验证工具无需访问原机密钥库。仅在可信设备上连接备份介质，切勿将备份、密码或私钥上传或随包分发。有权以当前用户运行的程序可能调用本机签名密钥，请勿在该账户下运行不受信的构建代码。

两个副本都丢失时，已有客户端不会信任新密钥。怀疑泄漏时暂停签发，通过独立可信渠道通知用户，核实新公钥后手动换装。保留当前公钥和历史签名用于核对。

## 每次发行

从干净的发行提交准备两版完整的 ZIP 和 EXE，先按项目约定核实素材许可、程序行为及最终包。在源码根目录运行。演示路径仅说明参数，以下命令不会创建发行版。

```powershell
$release = @{
    Version = '0.5.1'
    Voice = 'X:\待核验\三语版'
    Effects = 'X:\待核验\纯音效版'
    Changes = (Get-Content -Raw -Encoding utf8 'X:\待核验\更新说明.txt')
    Directory = 'X:\待核验\清单'
}
.\tools\release\UpdateManifest.ps1 @release -Action Prepare
Get-Content -LiteralPath (Join-Path $release.Directory 'LeafVein.updates')
```

核对当前提交、版本、版型、更新说明、内外程序的公钥与四件产物的摘要。清单中提交号来自当前 Git HEAD，不能单凭它证明附件由该提交构建。版本必须高于已安装版本才会提示升级。检查完并决定签发后才执行下一步。

```powershell
.\tools\release\UpdateManifest.ps1 @release -Action Sign
.\tools\release\UpdateManifest.ps1 @release -Action Verify
```

如使用离线备份，给 `Sign` 命令加上 `-BackupFile $backup`，在本机输入密码。签发工具会重算清单，比较原始字节并拒绝覆盖旧签名。`Verify` 用客户端同版的已锁定核心验证四个组合。核验时需保留该版本源码、核心、说明与四个产物。

收到发布授权后，将 `LeafVein.updates`、`LeafVein.updates.sig` 和清单中列出的四个原始附件放进同一稳定版 Release。沿用 `v主版.次版.修订` 标签和原文件名，不改行尾或编码。下载地址为 `https://github.com/5942beat-dotcom/LeafVein/releases/latest/download/LeafVein.updates`。校验和文件可另附。普通启动不自动检查，签名或内容错误时不会启动下载的程序。
