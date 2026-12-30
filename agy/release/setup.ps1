# SPDX-License-Identifier: MIT
# Windows PowerShell 5.1. No elevation, app termination, registration or network.
[CmdletBinding()]
param([Parameter(Mandatory=$true)][ValidateSet('Check','Install','Uninstall','Restore','Quota','Start')][string]$Action)
$ErrorActionPreference='Stop'
# Keep this process on the matching inbox Windows PowerShell modules, even when launched from pwsh.
$env:PSModulePath=[IO.Path]::Combine($PSHOME,"Modules")
[Console]::OutputEncoding=New-Object System.Text.UTF8Encoding($false)
$base=Split-Path -Parent $PSScriptRoot
$id='rhinelab-dew'
$package=Join-Path $base $id
$profileRoot=$env:USERPROFILE
function Assert-DewDirectory([string]$path,[switch]$Create) {
    $dir=[IO.DirectoryInfo]::new([IO.Path]::GetFullPath($path))
    if($dir.FullName -notmatch '^[A-Za-z]:\\'){throw '请使用 Windows 本地磁盘。'}
    if($dir.Parent){ Assert-DewDirectory $dir.Parent.FullName -Create:$Create }
    elseif([IO.DriveInfo]::new($dir.FullName).DriveType -notin 'Fixed','Removable'){throw '请解压到本地磁盘。'}
    if(!(Test-DewFolder $dir.FullName)){
        if(!$Create){throw ('找不到目录 '+$dir.Name+'。请完整解压安装包。')}
        [void][IO.Directory]::CreateDirectory($dir.FullName)
        if(!(Test-DewFolder $dir.FullName)){throw '无法核实新建目录。'}
    }
}
function Test-DewFolder([string]$path) {
    try { $flags=[IO.File]::GetAttributes($path) }
    catch [IO.FileNotFoundException] { return $false }
    catch [IO.DirectoryNotFoundException] { return $false }
    if(($flags -band [IO.FileAttributes]::ReparsePoint) -or !($flags -band [IO.FileAttributes]::Directory)){
        throw ('目录位置有链接或同名文件，请检查 '+[IO.Path]::GetFileName($path))
    }
    return $true
}
function Assert-DewRegular([string]$path) {
    if(-not [IO.File]::Exists($path) -or
       ([IO.File]::GetAttributes($path) -band [IO.FileAttributes]::ReparsePoint)){
        throw ('缺少普通文件或路径为链接。请检查 '+[IO.Path]::GetFileName($path))
    }
}
function Read-DewObject([string]$path) {
    Assert-DewRegular $path
    if([IO.FileInfo]::new($path).Length -gt 1MB){throw '清单文件过大。'}
    return ([IO.File]::ReadAllText($path,[Text.Encoding]::UTF8)|ConvertFrom-Json)
}
function Get-DewMap([string]$dir) {
    Assert-DewDirectory $dir
    $map=@{}
    $pending=[Collections.Generic.Stack[string]]::new()
    $pending.Push($dir)
    [long]$bytes=0
    $count=0
    while($pending.Count){
        foreach($f in [IO.DirectoryInfo]::new($pending.Pop()).EnumerateFileSystemInfos()){
            $count++
            if($count -gt 512 -or ($f.Attributes -band [IO.FileAttributes]::ReparsePoint)){
                throw '晨露目录中含链接或条目过多。请先检查目录。'
            }
            if($f.Attributes -band [IO.FileAttributes]::Directory){$pending.Push($f.FullName); continue}
            $name=$f.FullName.Substring($dir.Length+1).Replace('\','/')
            $bytes+=$f.Length
            if($bytes -gt 512MB -or $map.ContainsKey($name)){throw '安装目录过大或含重名文件。'}
            $map[$name]=(Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash
        }
    }
    return $map
}
function Assert-DewMap($actual,$expected) {
    $names=@($expected.PSObject.Properties | ForEach-Object Name)
    if($names.Count -ne $actual.PSBase.Count -or $actual.PSBase.Count -eq 0){throw '文件数量与清单不一致，请重新解压到空目录。'}
    foreach($name in $names){
        if(!$actual.ContainsKey($name) -or $actual[$name] -ne $expected.$name){throw ('文件校验失败，请检查 '+$name)}
    }
}
function Read-DewPlugin([string]$dir) {
    Assert-DewDirectory $dir
    Assert-DewDirectory (Join-Path $dir 'sidecars\opening')
    $p=Read-DewObject (Join-Path $dir 'plugin.json')
    $side=Read-DewObject (Join-Path $dir 'sidecars\opening\sidecar.json')
    if($p.name -isnot [string] -or $p.name -cne $id -or $p.version -isnot [string] -or
       $side.command -isnot [string] -or $p.version -notmatch '^1\.\d+\.\d+$' -or $side.command -cne 'node' -or
       $side.args -isnot [array] -or $side.args.Length -ne 3 -or
       $side.args[0] -isnot [string] -or $side.args[1] -isnot [string] -or $side.args[2] -isnot [string] -or
       $side.args[0] -cne '--no-warnings' -or
       $side.args[1] -cne 'main.mjs' -or $side.args[2] -cne $p.version){
        throw '未能确认原目录是受支持的晨露插件，保留原目录。'
    }
    return $p
}
function Read-DewPackage {
    $meta=Read-DewObject (Join-Path $base 'files.json')
    if($meta.product -isnot [string] -or $meta.version -isnot [string] -or $meta.edition -isnot [string] -or
       $meta.product -cne $id -or $meta.version -cne '1.0.2' -or $meta.edition -cnotin @('Trilingual','Effects')){
        throw '请使用完整的晨露 1.0.2 Windows 安装包。'
    }
    foreach($item in $meta.tools.PSObject.Properties){
        if($item.Name -cnotmatch '^(tools/[a-z]+\.ps1|[A-Za-z]+\.cmd|Studio-AGY\.html|开屏预览\.html|从这里开始\.html|使用说明\.txt)$'){
            throw '配套文件清单异常。'
        }
        $path=Join-Path $base $item.Name
        Assert-DewRegular $path
        if((Get-FileHash -LiteralPath $path).Hash -ne $item.Value){throw ('配套文件校验失败，请检查 '+$item.Name)}
    }
    $plugin=Read-DewPlugin $package
    if($plugin.version -cne $meta.version){throw '安装包版本不一致。'}
    Assert-DewMap (Get-DewMap $package) $meta.files
    return $meta
}
# Only reviewed pre-1.0 sidecars may cross the release numbering reset.
function Test-DewLegacy([string]$version,$files) {
    $entry=$files['sidecars/opening/main.mjs']
    switch -Exact ($version) {
        '1.4.6' { return $entry -eq '83b5ff304fef45fc36ac42fc5e26ee649d0984f31d22121bb8e48998a6504564' }
        '1.4.7' { return $entry -in @(
            '04506fe2e8cce45faf08d9bad2219e5ec04051cfb77d558fd4562a726a7f8a95',
            '9ecd264a11183ad89be94a60d6443aaca24ed4134755564eb862cf2fdc9bc009'
        ) }
        default { return $false }
    }
}
function Get-DewSlots {
    Get-ChildItem -LiteralPath $history -Directory -Force | Where-Object {$_.Name -cmatch '^\d{8}-\d{6}-\d{7}-[0-9a-f]{8}$'} | Sort-Object Name -Descending
}
function Save-DewSnapshot([string]$from,[string]$reason,$reviewed) {
    $p=Read-DewPlugin $from
    $map=Get-DewMap $from
    if($null -ne $reviewed -and ($map.PSBase.Count -ne $reviewed.PSBase.Count -or
        @($reviewed.PSBase.Keys | Where-Object { $reviewed[$_] -ne $map[$_] }).Count -gt 0)){
        throw '安装检查后原目录已变化，已保留当前文件。请重新检查。'
    }
    # Keep restore order monotonic across a clock or timezone change.
    Assert-DewDirectory $history -Create
    $stamp=[datetime]::UtcNow
    $format='yyyyMMdd-HHmmss-fffffff'
    $last=Get-DewSlots | Select-Object -First 1
    if($last){
        $prev=[datetime]::ParseExact($last.Name.Substring(0,23),$format,[cultureinfo]::InvariantCulture)
        if($stamp -le $prev){$stamp=$prev.AddTicks(1)}
    }
    $key=$stamp.ToString($format,[cultureinfo]::InvariantCulture)+'-'+[guid]::NewGuid().ToString('N').Substring(0,8)
    $slot=Join-Path $history $key
    Assert-DewDirectory $slot -Create
    $data=[ordered]@{product=$id;version=$p.version;reason=$reason;files=$map}
    [IO.File]::WriteAllText((Join-Path $slot 'backup.json'),($data|ConvertTo-Json -Depth 5),[Text.Encoding]::UTF8)
    $dest=Join-Path $slot $id
    [IO.Directory]::Move($from,$dest)
    return [pscustomobject]@{Path=$dest;Files=($data|ConvertTo-Json -Depth 5|ConvertFrom-Json).files}
}
function Read-DewBackup {
    Assert-DewDirectory $history
    $folders=Get-DewSlots
    foreach($item in $folders){
        Assert-DewDirectory $item.FullName
        $candidate=Join-Path $item.FullName $id
        if(!(Test-DewFolder $candidate)){continue}
        $record=Read-DewObject (Join-Path $item.FullName 'backup.json')
        $prior=Read-DewPlugin $candidate
        if($record.product -isnot [string] -or $record.version -isnot [string] -or $record.product -cne $id -or $record.version -cne $prior.version){throw '还原记录与备份不匹配。'}
        Assert-DewMap (Get-DewMap $candidate) $record.files
        return [pscustomobject]@{Path=$candidate;Files=$record.files}
    }
    throw '没有可还原的晨露备份。'
}
function Start-DewClient($info,$meta) {
    if(!(Test-DewFolder $target)){throw '请先运行 Install.cmd 安装晨露。'}
    Assert-DewDirectory $target
    try { Assert-DewMap (Get-DewMap $target) $meta.files }
    catch { throw '已安装的文件与本包不同。请使用当前版本的 Start.cmd，或先运行本包 Install.cmd。' }
    if(!$info.HostPath){throw '未找到受支持的 Antigravity 桌面端。请先安装并启动一次。'}
    $client=$info.HostPath
    Write-Host '  为显示双环和开屏，晨露要在这次启动时打开本机调试连接。' -ForegroundColor Yellow
    Write-Host '  使用随机本地端口。其他本机程序也可能借此读取或操作 AGY 窗口。'
    Write-Host '  仅在可信的个人电脑上使用，勿转发端口。完全退出 AGY 后连接结束。'
    Write-Host '  此入口直接启动官方桌面端，不会带入自定义快捷方式的代理参数。'
    Write-Host '  若依赖代理启动器，或原入口已有调试连接，请按 N，按使用说明操作。'
    Write-Host ''
    Write-Host '  同意并启动本次会话？输入 Y 确认，直接回车取消 [y/N] ' -NoNewline
    if([Console]::ReadLine() -ine 'Y'){throw '已取消，未启动 Antigravity。'}
    if((Get-DewEnvironment -Fast).Running){throw 'Antigravity 已经在运行。请保存工作，完全退出后再试。'}
    if([MorningDew.LocalPaths]::Client($info.HostSource) -cne $client){
        throw 'Antigravity 安装位置已改变，请重新检查。'
    }
    $clientDir=[IO.Path]::GetDirectoryName($client)
    Assert-DewDirectory $clientDir
    Assert-DewRegular $client
    $opened=[IO.File]::OpenRead($client)
    try {
        $signed=Get-AuthenticodeSignature -LiteralPath $client
        if($signed.Status -ne 'Valid' -or !$signed.SignerCertificate -or
            $signed.SignerCertificate.GetNameInfo('SimpleName',$false) -cne 'Google LLC'){
            throw '无法核实 Antigravity 的 Google LLC 签名，未启动。'
        }
        $style=if([Console]::IsInputRedirected){'Hidden'}else{'Normal'}
        Start-Process -FilePath $client -WorkingDirectory $clientDir -WindowStyle $style -ArgumentList @(
            '--remote-debugging-address=127.0.0.1','--remote-debugging-port=0')
    } finally { $opened.Dispose() }
    Write-Host '  已请求启动。请在工作区按 Alt + Shift + D 或点击双环。' -ForegroundColor Green
    Write-Host '  若没有出现，请先完成登录并确认已启用晨露，再运行 Check.cmd。'
}
function Invoke-DewSetup {
    Assert-DewDirectory $profileRoot
    Assert-DewDirectory $PSScriptRoot
    $meta=Read-DewPackage
    # Embedded from the same LocalPaths.cs as the graphical installer by build.py.
    Add-Type -TypeDefinition @'
/*__DEW_LOCAL_PATHS__*/
'@
    $paths=[MorningDew.LocalPaths]::Inspect($profileRoot)
    $plugins=$paths.Plugins
    $target=$paths.Target
    $history=$paths.History
    $hold=$paths.Acquire()
    try { Invoke-DewAction } finally { $hold.Dispose() }
}
function Invoke-DewAction {
    . (Join-Path $PSScriptRoot 'inspect.ps1')
    $info=Get-DewEnvironment -Paths $paths
    $label=if($meta.edition -eq 'Trilingual'){'三语版'}else{'音效版'}
    Write-Host ''
    Write-Host "  晨露   /   Morning Dew     1.0.2     $label" -ForegroundColor Cyan
    Write-Host "  Windows x64   ·   Google Antigravity   ·   非官方同人"
    Write-Host ''
    if($paths.Redirected){
        Write-Host ('  已识别本机目录链接。插件实际位置  '+$target)
        Write-Host ('  备份实际位置  '+$history)
    }
    if(!$info.X64){throw '需要 Windows x64。'}
    $version=if($info.HostVersion){$info.HostVersion}else{'常见位置未找到，请确认已安装 Windows 桌面版'}
    $node=if($info.NodeVersion){$info.NodeVersion}else{'未检测到系统 Node。请使用宿主提供的运行环境或 Node 22'}
    $quota=@{custom='自定义数据目录，未检测。导入仅支持默认位置';verified='文件匹配，登录与剩余额度需到工作区确认';invalid='文件不匹配，请先检查组件';missing='未导入，主题和提醒仍可使用'}[$info.Quota]
    Write-Host ('  安装包完整     '+@($meta.files.PSObject.Properties).Count+' 个插件文件')
    Write-Host "  桌面版         $version"
    Write-Host "  Node           $node"
    Write-Host "  额度组件       $quota"
    if($info.HostVersion -and $info.HostVersion -notmatch '^2\.43\.1(\.0)?$'){Write-Host '  提示   本版按 AGY 2.43.1 适配，其他版本请先试用。' -ForegroundColor Yellow}
    Write-Host ''
    if($info.NodeVersion -match '^v?(\d+)\.' -and [int]$Matches[1] -lt 22){
        Write-Host '  提示   检测到的 Node 低于 22。若宿主未提供兼容运行环境，请安装 Node 22 再启动。' -ForegroundColor Yellow
    }
    if($Action -eq 'Quota'){
        if($info.Quota -eq 'custom'){throw '当前设置了自定义数据目录。此工具只支持默认位置，未更改文件。'}
        & (Join-Path $PSScriptRoot 'quota.ps1');return
    }
    if($Action -ne 'Check' -and $info.Running){throw '请保存工作，从系统托盘完全退出 Antigravity 后再试。本工具不会关闭窗口。'}
    if($Action -eq 'Start'){Start-DewClient $info $meta;return}
    $exists=Test-DewFolder $target
    if($exists){
        $active=Read-DewPlugin $target
        Write-Host "  已安装         $($active.displayName) $($active.version)"
    }
    if($Action -eq 'Check'){
        if(!$exists){Write-Host '  本用户尚未安装晨露。准备好后请双击 Install.cmd。';return}
        $installedFiles=Get-DewMap $target
        $same=$active.version -ceq $meta.version -and ($active.displayName -ceq $meta.label -or
            $installedFiles['sidecars/opening/bridge.mjs'] -eq $meta.files.'sidecars/opening/bridge.mjs' -or
            $installedFiles['panel.js'] -eq $meta.files.'panel.js')
        if([version]$active.version -gt [version]$meta.version){
            if(!(Test-DewLegacy $active.version $installedFiles)){throw '检测到更高版本，已保留。请使用匹配版本的安装包。'}
            Write-Host '  已识别早期版本。安装正式版时将备份旧插件，保留设置和壁纸。'
        }elseif($same){
            Assert-DewMap $installedFiles $meta.files
            Write-Host '  已安装文件与此包一致。' -ForegroundColor Green
        }else{Write-Host '  已安装内容与此包不同，仅检查了插件标识和启动项。请用对应版本核对文件。'}
        $state=switch($info.Runtime){
            'ready' {'已连接过工作区，请完成 AGY 登录后在主窗口核实双环'}
            'connected' {'已连接宿主，请打开工作区确认面板'}
            'waiting-for-app' {'晨露已启动，正在等待 AGY 的本机调试连接'}
            default {'暂未核实，请确认 AGY 已打开并已启用晨露'}
        }
        Write-Host ('  运行状态       '+$state)
        if($info.Runtime -notin 'connected','ready'){
            Write-Host '  原版 AGY 入口通常没有本机调试连接。若双环未出现，完全退出后用 Start.cmd。' -ForegroundColor Yellow
            Write-Host '  依赖自定义代理启动器时请先看使用说明，保留原入口。'
        }
        Write-Host '  在工作区按 Alt + Shift + D 核实面板。若没有反应，到插件页确认晨露已启用。'
        return
    }
    if($Action -eq 'Uninstall' -and !$exists){Write-Host '  未发现已安装的晨露。';return}
    if($Action -eq 'Restore'){$restore=Read-DewBackup;$source=$restore.Path;$expected=$restore.Files}
    $old=$null
    if($Action -eq 'Install' -and $exists){
        $old=Get-DewMap $target
        if([version]$active.version -gt [version]$meta.version){
            if(!(Test-DewLegacy $active.version $old)){throw '检测到更高版本，已保留。请使用匹配版本的安装包。'}
            Write-Host '  正式版从 1.0.0 开始编号。将先备份旧插件，保留设置和壁纸。'
        }
        if($old.PSBase.Count -eq @($meta.files.PSObject.Properties).Count -and
            @($old.PSBase.Keys|Where-Object {$old[$_] -ne $meta.files.$_}).Count -eq 0){
            Write-Host '  已经安装相同版本，文件全部一致。请用 Start.cmd 或已有调试入口启动，在工作区按 Alt + Shift + D。';return
        }
    }
    $backup=$null
    $stage=$null
    try {
        if($Action -eq 'Install'){
            Assert-DewDirectory $history -Create
            $stage=Join-Path $history ('staging-'+[guid]::NewGuid().ToString('N'))
            Assert-DewDirectory $stage -Create
            foreach($file in $meta.files.PSObject.Properties){
                $srcFile=Join-Path $package $file.Name
                $destFile=Join-Path $stage $file.Name
                Assert-DewDirectory ([IO.Path]::GetDirectoryName($destFile)) -Create
                Assert-DewRegular $srcFile
                [IO.File]::Copy($srcFile,$destFile,$false)
            }
            $expected=$meta.files
            $source=$stage
        }
        Assert-DewDirectory $plugins -Create
        if((Get-DewEnvironment -Fast).Running){throw '发现 Antigravity 正在运行，请退出后重试。'}
        if($Action -eq 'Install'){Assert-DewMap (Get-DewMap $stage) $expected}
        if($exists){$backup=Save-DewSnapshot $target $Action $old}
        if($Action -eq 'Uninstall'){
            Write-Host '  已卸载晨露。设置和自定义壁纸仍在，双击 Restore.cmd 可恢复。' -ForegroundColor Green
        }else{
            if($Action -eq 'Restore'){Assert-DewMap (Get-DewMap $source) $expected}
            [IO.Directory]::Move($source,$target)
            try {Assert-DewMap (Get-DewMap $target) $expected}
            catch {
                # Do not discard unexpected files. Return them to their original, still unoccupied location.
                if($Action -eq 'Restore'){[IO.Directory]::Move($target,$source)}
                else{[IO.Directory]::Move($target,(Join-Path $history ('unverified-'+[guid]::NewGuid().ToString('N'))))}
                throw
            }
            Write-Host '  晨露已就位。请双击 Start.cmd，阅读提示后按 Y 启动。' -ForegroundColor Green
            Write-Host '  已有本机调试入口可照用。依赖代理启动器请先看使用说明。'
            Write-Host '  在工作区按 Alt + Shift + D。若没有双环，请到「插件 → 已安装」确认启用。'
        }
        if($backup){Write-Host ('  此前版本       '+(Split-Path -Leaf (Split-Path -Parent $backup.Path)))}
    } catch {
        $caught=$_
        if($backup){
            try {
                Assert-DewDirectory $plugins
                Assert-DewMap (Get-DewMap $backup.Path) $backup.Files
                [IO.Directory]::Move($backup.Path,$target)
                Assert-DewMap (Get-DewMap $target) $backup.Files
                Write-Host '  操作未完成，先前版本已放回。' -ForegroundColor Yellow
            } catch {
                Write-Host '  暂时无法自动还原。请保留备份目录，退出 AGY 后用 Restore.cmd 还原。' -ForegroundColor Yellow
            }
        }
        throw $caught
    } finally {
        if($stage -and [IO.Directory]::Exists($stage)){
            # An incomplete tree may contain content created by another writer.
            Write-Host ('  暂存未移入。请保留并检查 '+$stage) -ForegroundColor Yellow
        }
    }
}
$lock=$null
try {
    if($Action -ne 'Check'){
        $new=$false
        $lock=[Threading.Mutex]::new($true,'Local\MorningDewInstall-rhinelab-dew',[ref]$new)
        if(!$new){$lock.Dispose();$lock=$null;throw '另一个晨露安装程序正在运行。'}
    }
    Invoke-DewSetup
} catch {
    Write-Host ('  '+$_.Exception.Message) -ForegroundColor Yellow
    exit 1
} finally {
    if($lock){$lock.ReleaseMutex();$lock.Dispose()}
}
exit 0
