#requires -Version 5.1
$ErrorActionPreference = 'Stop'
$expectedHash = 'a96005a611213c9136a0d54c3b842076c2ee93ee7fd40455e24bd84da1203018'

function Get-QuotaAttributes([string]$Path) {
    try { $attributes = [IO.File]::GetAttributes($Path) }
    catch [IO.FileNotFoundException] { return $null }
    if ($attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw "拒绝使用重解析点：$Path"
    }
    return $attributes
}

function Assert-QuotaDirectory([string]$Path, [switch]$Create) {
    if ($Path -notmatch '^[A-Za-z]:\\') { throw "需要本机绝对路径：$Path" }
    $folder = [IO.DirectoryInfo]::new($Path)
    if ($folder.Parent) {
        Assert-QuotaDirectory $folder.Parent.FullName -Create:$Create
    } elseif ([IO.DriveInfo]::new($folder.FullName).DriveType -notin 'Fixed','Removable','CDRom','Ram') {
        throw "仅支持本机磁盘：$Path"
    }
    $attributes = Get-QuotaAttributes $folder.FullName
    if ($null -eq $attributes -and $Create) {
        [void][IO.Directory]::CreateDirectory($folder.FullName)
        $attributes = Get-QuotaAttributes $folder.FullName
    }
    if ($null -eq $attributes -or -not ($attributes -band [IO.FileAttributes]::Directory)) {
        throw "目录不存在或类型不正确：$Path"
    }
}

function Open-QuotaFile([string]$Path) {
    Assert-QuotaDirectory ([IO.Path]::GetDirectoryName($Path))
    $attributes = Get-QuotaAttributes $Path
    if ($null -eq $attributes -or ($attributes -band [IO.FileAttributes]::Directory)) {
        throw "找不到可用的额度组件文件：$Path"
    }
    $stream = [IO.File]::OpenRead($Path)
    try {
        if ($stream.Length -ne 335365632 -or
            (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash -ine $expectedHash) {
            throw "文件与指定的 Google CLI 1.6.4 不一致，拒绝导入或覆盖：$Path"
        }
        $signature = Get-AuthenticodeSignature -LiteralPath $Path
        if ($signature.Status -ne 'Valid' -or $signature.SignatureType -ne 'Authenticode' -or
            $null -eq $signature.SignerCertificate -or
            $signature.SignerCertificate.Subject -cnotmatch '^CN=Google LLC(?:,|$)') {
            throw "未通过 Google LLC Authenticode 签名验证：$Path"
        }
        $stream.Position = 0
        return $stream
    } catch {
        $stream.Dispose()
        throw
    }
}

Write-Host '额度查询组件为可选项。请将 Google CLI 1.6.4 的 agy.exe 放在本包根目录。'
Assert-QuotaDirectory $PSScriptRoot
[void](Get-QuotaAttributes $PSCommandPath)
$package = [IO.Directory]::GetParent($PSScriptRoot)
if ($null -eq $package) { throw '无法确定本包根目录。' }
$source = Open-QuotaFile ([IO.Path]::Combine($package.FullName, 'agy.exe'))
try {
    $gemini = [MorningDew.LocalPaths]::DataRoot($env:USERPROFILE)
    $directory = [IO.Path]::Combine($gemini, 'antigravity\sidecar_data\rhinelab-dew\opening\data\usage-1.6.4')
    Assert-QuotaDirectory $directory -Create
    $target = [IO.Path]::Combine($directory, 'agy.exe')
    if ($null -ne (Get-QuotaAttributes $target)) {
        (Open-QuotaFile $target).Dispose()
        Write-Host '已有额度组件通过验证，无需重复导入。'
    } else {
        $temporary = [IO.Path]::Combine($directory, ('agy-' + [guid]::NewGuid().ToString('N') + '.tmp.exe'))
        $output = [IO.File]::Open($temporary, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
        try {
            try { $source.CopyTo($output) } finally { $output.Dispose() }
            (Open-QuotaFile $temporary).Dispose()
            Assert-QuotaDirectory $directory
            if ($null -ne (Get-QuotaAttributes $target)) { throw '目标文件已出现，拒绝覆盖。' }
            [IO.File]::Move($temporary, $target)
        } catch {
            Assert-QuotaDirectory $directory
            if ($null -ne (Get-QuotaAttributes $temporary)) { [IO.File]::Delete($temporary) }
            throw
        }
        Write-Host '可选额度组件已导入。'
    }
} finally {
    $source.Dispose()
}
Write-Host '组件就绪不保证能够查询到额度，实际结果取决于已有登录状态及 Google 服务。'
