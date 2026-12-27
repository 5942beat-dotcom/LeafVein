# Selected Windows integration functions from CCDawn/Codex-Dynamic-Skin 1.10.2, MIT. See legal/engine.txt.
function Test-DreamSkinPathEqual {
  param([string]$Left, [string]$Right)
  if (-not $Left -or -not $Right) { return $false }
  try {
    return ([System.IO.Path]::GetFullPath($Left).TrimEnd('\') -ieq [System.IO.Path]::GetFullPath($Right).TrimEnd('\'))
  } catch {
    return $false
  }
}

function Test-DreamSkinCommandLineToken {
  param([string]$CommandLine, [string]$Token)
  if (-not $CommandLine -or -not $Token) { return $false }
  $pattern = '(?i)(?:^|[\s"])' + [regex]::Escape($Token) + '(?=$|[\s"])'
  return [regex]::IsMatch($CommandLine, $pattern)
}

function ConvertTo-DreamSkinProcessArgument {
  param([Parameter(Mandatory = $true)][AllowEmptyString()][string]$Value)
  if ($Value.Contains('"')) { throw 'Process arguments containing a double quote are not supported.' }
  if ($Value.Length -eq 0) { return '""' }
  if ($Value -notmatch '\s') { return $Value }
  $escaped = [regex]::Replace($Value, '(\\+)$', '$1$1')
  return '"' + $escaped + '"'
}

function ConvertTo-DreamSkinArgumentLine {
  param([AllowEmptyCollection()][string[]]$Arguments = @())
  return (($Arguments | ForEach-Object { ConvertTo-DreamSkinProcessArgument -Value $_ }) -join ' ')
}

function Get-DreamSkinProcessExecutablePath {
  param([Parameter(Mandatory = $true)][object]$ProcessInfo)
  if ($ProcessInfo.ExecutablePath) { return "$($ProcessInfo.ExecutablePath)" }
  try {
    $process = Get-Process -Id ([int]$ProcessInfo.ProcessId) -ErrorAction Stop
    if ($process.Path) { return "$($process.Path)" }
    return "$($process.MainModule.FileName)"
  } catch {
    return $null
  }
}

function Test-LeafStoreReadDenied([Management.Automation.ErrorRecord]$Record) {
  if ($Record.CategoryInfo.Category -eq 'PermissionDenied') { return $true }
  for ($cause=$Record.Exception; $null -ne $cause; $cause=$cause.InnerException) {
    if ($cause -is [UnauthorizedAccessException] -or $cause -is [Security.SecurityException] -or
        $cause.HResult -eq [int]0x80070005 -or
        ($cause -is [ComponentModel.Win32Exception] -and $cause.NativeErrorCode -eq 5)) { return $true }
  }
  return $false
}

function ConvertTo-DreamSkinCodexInstall {
  param(
    [Parameter(Mandatory = $true)][object]$Package,
    [AllowNull()][object]$Manifest
  )
  if ("$($Package.Name)" -ine 'OpenAI.Codex' -or -not $Package.InstallLocation -or
    -not $Package.PackageFullName -or -not $Package.PackageFamilyName -or
    "$($Package.SignatureKind)" -ine 'Store' -or [bool]$Package.IsDevelopmentMode) {
    return $null
  }
  $packageRoot = "$($Package.InstallLocation)"
  $executable = Join-Path $packageRoot 'app\ChatGPT.exe'
  try {
    if (-not (Test-Path -LiteralPath $executable -PathType Leaf -ErrorAction Stop)) { return $null }
    if (-not $PSBoundParameters.ContainsKey('Manifest')) {
      $Manifest = Get-AppxPackageManifest -Package $Package -ErrorAction Stop
    }
    $applications = @($Manifest.Package.Applications.Application | Where-Object {
      "$($_.Executable)".Replace('/', '\') -ieq 'app\ChatGPT.exe'
    })
    # This Store build registers both ChatGPT and Skydive against one file.
    # Resolve only this exact pair, never choose an ambiguous first match.
    if ($applications.Count -eq 2 -and
        "$($Package.PackageFamilyName)" -ceq 'OpenAI.Codex_2p2nqsd0c76g0' -and
        "$($Package.Status)" -ceq 'Ok') {
      $chat = @($applications | Where-Object {
        $_.Id -ceq 'App' -and $_.EntryPoint -ceq 'Windows.FullTrustApplication' -and
          $_.VisualElements.DisplayName -ceq 'ChatGPT'
      })
      $other = @($applications | Where-Object {
        $_.Id -ceq 'Skydive' -and $_.EntryPoint -ceq 'Windows.FullTrustApplication' -and
          $_.VisualElements.DisplayName -ceq 'Skydive'
      })
      if ($chat.Count -ne 1 -or $other.Count -ne 1) { return $null }
      if ((Get-AuthenticodeSignature -LiteralPath $executable).Status -ne 'Valid') { return $null }
      $applications = $chat
    }
    if ($applications.Count -ne 1) { return $null }
    $applicationId = "$($applications[0].Id)"
  } catch {
    if (Test-LeafStoreReadDenied $_) { throw }
    return $null
  }
  $packageFamilyName = "$($Package.PackageFamilyName)"
  if ($packageFamilyName -cnotmatch '^[A-Za-z0-9._-]{1,128}$' -or
    $applicationId -cnotmatch '^[A-Za-z0-9._-]{1,64}$') {
    return $null
  }
  return [pscustomobject]@{
    PackageRoot = $packageRoot
    Executable = $executable
    Version = "$($Package.Version)"
    PackageFullName = "$($Package.PackageFullName)"
    PackageFamilyName = $packageFamilyName
    ApplicationId = $applicationId
    AppUserModelId = "$packageFamilyName!$applicationId"
    SignatureKind = "$($Package.SignatureKind)"
  }
}

function Get-DreamSkinRegisteredCodexInstalls {
  try {
    $packages = @(Get-AppxPackage -Name 'OpenAI.Codex' -ErrorAction Stop | Sort-Object Version -Descending)
  } catch {
    if (Test-LeafStoreReadDenied $_) { throw '商店版 ChatGPT 注册信息验证失败。读取权限不足，已停止操作。' }
    throw '商店版 ChatGPT 注册信息验证失败。已停止操作。'
  }
  $installs = @()
  $denied = $false
  foreach ($package in $packages) {
    try {
      $install = ConvertTo-DreamSkinCodexInstall -Package $package
      if ($null -ne $install) { $installs += $install }
    } catch {
      if (!(Test-LeafStoreReadDenied $_)) { throw }
      $denied = $true
    }
  }
  # Only a successful, empty query means that this user has no registration.
  if ($packages.Count -and !$installs.Count) {
    if ($denied) { throw '商店版 ChatGPT 应用文件或清单验证失败。读取权限不足，已停止操作。' }
    throw '商店版 ChatGPT 验证失败。已找到注册信息，但无法确认应用文件、清单或入口。'
  }
  return $installs
}

# Probe only the roots inherited by this invocation of Check.cmd. This must
# not create missing folders, enumerate tool sessions or affect normal launch.
function Get-LeafTempRoots {
  $seen=@{}
  foreach($name in 'TEMP','TMP'){
    $path=[Environment]::GetEnvironmentVariable($name,'Process')
    if([string]::IsNullOrWhiteSpace($path)){continue}
    $key=$path.TrimEnd('\','/')
    if($seen.ContainsKey($key)){$seen[$key].Name+="/$name";continue}
    $entry=[pscustomobject]@{Name=$name;State='Unknown';FreeGiB=$null}
    $seen.Add($key,$entry)
    # A network path may be intentional. Do not contact a share or assume
    # that its free space represents that of the system volume.
    if($path -notmatch '^[A-Za-z]:[\\/]'){continue}
    try{
      $drive=[IO.DriveInfo]::new([IO.Path]::GetPathRoot($path))
      if($drive.DriveType -ne 'Fixed' -or !$drive.IsReady){continue}
      $entry.State=if([IO.Directory]::Exists($path)){'Present'}else{'Unavailable'}
      $entry.FreeGiB=[Math]::Round($drive.AvailableFreeSpace/1GB,2)
    }catch{continue}
  }
  $seen.Values | Sort-Object Name
}

function Get-DreamSkinCodexInstall {
  $installs = @(Get-DreamSkinRegisteredCodexInstalls)
  if ($installs.Count -eq 0) { throw '当前用户未注册商店版 ChatGPT。请在 Microsoft Store 安装或更新支持 Codex 的 ChatGPT，再打开叶脉。' }
  return $installs[0]
}

function Assert-DreamSkinCodexDirectLaunchTarget {
  param([Parameter(Mandatory = $true)][object]$Codex)
  $expectedExecutable = if ($Codex.PackageRoot) {
    Join-Path "$($Codex.PackageRoot)" 'app\ChatGPT.exe'
  } else {
    $null
  }
  $expectedAppUserModelId = if ($Codex.PackageFamilyName -and $Codex.ApplicationId) {
    "$($Codex.PackageFamilyName)!$($Codex.ApplicationId)"
  } else {
    $null
  }
  if ("$($Codex.SignatureKind)" -ine 'Store' -or -not $Codex.PackageFullName -or
    -not $expectedExecutable -or -not $expectedAppUserModelId -or
    "$($Codex.AppUserModelId)" -cne $expectedAppUserModelId -or
    -not (Test-DreamSkinPathEqual -Left "$($Codex.Executable)" -Right $expectedExecutable) -or
    -not (Test-Path -LiteralPath $expectedExecutable -PathType Leaf)) {
    throw 'Direct launch requires the exact executable from the validated OpenAI.Codex Store package.'
  }
}

function Start-DreamSkinCodexDirect {
  param(
    [Parameter(Mandatory = $true)][object]$Codex,
    [Parameter(Mandatory = $true)][AllowEmptyCollection()][string[]]$Arguments,
    [switch]$Activation
  )
  Assert-DreamSkinCodexDirectLaunchTarget -Codex $Codex
  $options=@{FilePath=$Codex.Executable;PassThru=$true;ErrorAction='Stop'}
  if($Arguments.Count){$options.ArgumentList=ConvertTo-DreamSkinArgumentLine -Arguments $Arguments}
  $process=Start-Process @options
  try {
    if ($process.Id -le 0) { throw 'Windows did not return a Codex process ID after direct launch.' }
    # Electron can show the original window before the transient second
    # process has finished forwarding its request. Never count that process
    # as a new owner or relax any identity check while it is exiting.
    if($Activation -and !$process.WaitForExit(6500)){
      throw '唤回请求尚未结束。未连接其他实例，请使用 ChatGPT 原生托盘打开。'
    }
    return $process.Id
  } finally {
    $process.Dispose()
  }
}

function Test-DreamSkinWebSocketUrl {
  param([string]$Value, [int]$Port)
  try {
    $uri = [Uri]$Value
    $hostName = $uri.Host.ToLowerInvariant()
    return ($uri.IsAbsoluteUri -and $uri.Scheme -eq 'ws' -and $uri.Port -eq $Port -and
      $hostName -in @('127.0.0.1', 'localhost', '::1', '[::1]') -and -not $uri.UserInfo -and
      -not $uri.Query -and -not $uri.Fragment -and
      $uri.AbsolutePath -cmatch '^/devtools/(?:page|browser)/[A-Za-z0-9._-]{1,200}$')
  } catch {
    return $false
  }
}

function Test-DreamSkinCdpPageTarget {
  param([AllowNull()][object]$Target, [int]$Port)
  if ($null -eq $Target -or "$($Target.type)" -cne 'page' -or
    $Target.url -isnot [string] -or $Target.url -cnotmatch '^app://(?:-/index\.html|codex/(?:index\.html)?)(?:[?#]|$)') {
    return $false
  }
  if ($Target.id -isnot [string]) { return $false }
  $targetId = "$($Target.id)"
  $webSocketUrl = "$($Target.webSocketDebuggerUrl)"
  if (-not (Test-DreamSkinBrowserId -Value $targetId) -or
    -not (Test-DreamSkinWebSocketUrl -Value $webSocketUrl -Port $Port)) {
    return $false
  }
  try {
    return ([Uri]$webSocketUrl).AbsolutePath -ceq "/devtools/page/$targetId"
  } catch {
    return $false
  }
}

function Get-DreamSkinCdpTargets {
  param([int]$Port)
  try {
    $targets = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/json/list" -TimeoutSec 2 `
      -MaximumRedirection 0 -ErrorAction Stop
    return @($targets | Where-Object { Test-DreamSkinCdpPageTarget -Target $_ -Port $Port })
  } catch {
    return @()
  }
}

function Test-DreamSkinBrowserId {
  param([string]$Value)
  return [bool]($Value -and $Value.Length -le 200 -and $Value -cmatch '^[A-Za-z0-9._-]+$')
}

function Get-DreamSkinCdpBrowserIdentity {
  param([int]$Port)
  try {
    $version = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/json/version" -TimeoutSec 2 `
      -MaximumRedirection 0 -ErrorAction Stop
    $webSocketUrl = "$($version.webSocketDebuggerUrl)"
    if (-not (Test-DreamSkinWebSocketUrl -Value $webSocketUrl -Port $Port)) { return $null }
    $uri = [Uri]$webSocketUrl
    $match = [regex]::Match($uri.AbsolutePath, '^/devtools/browser/(?<id>[A-Za-z0-9._-]{1,200})$')
    if (-not $match.Success -or $uri.Query -or $uri.Fragment) { return $null }
    $browserId = $match.Groups['id'].Value
    if (-not (Test-DreamSkinBrowserId -Value $browserId)) { return $null }
    return [pscustomobject]@{
      BrowserId = $browserId
      WebSocketDebuggerUrl = $webSocketUrl
      Browser = "$($version.Browser)"
    }
  } catch {
    return $null
  }
}

function Get-DreamSkinPortListeners {
  param([ValidateRange(1,65535)][int]$Port)
  # Read a fresh owner table on each side of the identity check. Starting
  # the NetTCPIP CIM provider for every read can cost seconds on Windows.
  if (!('LeafVein.Listener' -as [type])) {
    Add-Type -Path (Join-Path $PSScriptRoot 'Listener.cs') -ErrorAction Stop
  }
  return [LeafVein.Listener]::ForPort($Port)
}

function Test-DreamSkinPortAvailable {
  param([int]$Port)
  return (Get-DreamSkinPortListeners -Port $Port).Count -eq 0
}

function Test-DreamSkinCodexPortOwner {
  param([int]$Port, [Parameter(Mandatory = $true)][object]$Codex, [int]$ExpectedPid)
  $listeners = Get-DreamSkinPortListeners -Port $Port
  if ($listeners.Count -eq 0) { return $false }
  foreach ($listener in $listeners) {
    if ($listener.LocalAddress -notin @('127.0.0.1', '::1')) { return $false }
    if ($ExpectedPid -and ($listener.LocalAddress -ne '127.0.0.1' -or $listener.OwningProcess -ne $ExpectedPid)) { return $false }
    $process = Get-CimInstance Win32_Process -Filter "ProcessId = $([int]$listener.OwningProcess)" -ErrorAction SilentlyContinue
    $processPath = if ($process) { Get-DreamSkinProcessExecutablePath -ProcessInfo $process } else { $null }
    if (-not $processPath -or -not (Test-DreamSkinPathEqual -Left $processPath -Right $Codex.Executable)) {
      return $false
    }
  }
  return $true
}

function Get-DreamSkinVerifiedCdpIdentity {
  param([int]$Port, [Parameter(Mandatory = $true)][object]$Codex, [int]$ExpectedPid, [switch]$OwnerOnly)
  if (-not (Test-DreamSkinCodexPortOwner -Port $Port -Codex $Codex -ExpectedPid $ExpectedPid)) { return $null }
  $browser = Get-DreamSkinCdpBrowserIdentity -Port $Port
  if ($null -eq $browser) { return $null }
  # The native tray can outlive every renderer. Only activation and an
  # explicit quit may validate the process without an application page.
  $targetCount = $null
  if (-not $OwnerOnly) {
    $targetCount = @(Get-DreamSkinCdpTargets -Port $Port).Count
    if ($targetCount -eq 0) { return $null }
  }
  if (-not (Test-DreamSkinCodexPortOwner -Port $Port -Codex $Codex -ExpectedPid $ExpectedPid)) { return $null }
  return [pscustomobject]@{
    BrowserId = $browser.BrowserId
    BrowserWebSocketDebuggerUrl = $browser.WebSocketDebuggerUrl
    Browser = $browser.Browser
    TargetCount = $targetCount
  }
}

function Wait-DreamSkinPortAvailable {
  param([int]$Port, [int]$TimeoutSeconds = 5)
  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  do {
    if (Test-DreamSkinPortAvailable -Port $Port) { return $true }
    Start-Sleep -Milliseconds 200
  } while ((Get-Date) -lt $deadline)
  return $false
}

function Get-DreamSkinProcessStartedAt {
  param([int]$ProcessId)
  try {
    return (Get-Process -Id $ProcessId -ErrorAction Stop).StartTime.ToUniversalTime().ToString('o')
  } catch {
    return $null
  }
}

function Clear-DreamSkinStandardHandleInheritance {
  if (-not ('DreamSkin.NativeHandles' -as [type])) {
    Add-Type -Namespace DreamSkin -Name NativeHandles -MemberDefinition @'
[DllImport("kernel32.dll", SetLastError = true)]
public static extern IntPtr GetStdHandle(int nStdHandle);
[DllImport("kernel32.dll", SetLastError = true)]
public static extern bool SetHandleInformation(IntPtr hObject, int dwMask, int dwFlags);
'@
  }
  foreach ($stdHandle in @(-10, -11, -12)) {
    try {
      $handle = [DreamSkin.NativeHandles]::GetStdHandle($stdHandle)
      if ($handle -ne [IntPtr]::Zero -and $handle -ne [IntPtr](-1)) {
        [void][DreamSkin.NativeHandles]::SetHandleInformation($handle, 1, 0)
      }
    } catch {
      # Handle hygiene is an optimization; startup must not depend on it.
    }
  }
}

function Start-DreamSkinDetachedNodeDaemon {
  param(
    [Parameter(Mandatory = $true)][string]$NodePath,
    [Parameter(Mandatory = $true)][AllowEmptyCollection()][string[]]$ArgumentList,
    [Parameter(Mandatory = $true)][string]$StdoutPath,
    [Parameter(Mandatory = $true)][string]$StderrPath,
    [ValidateRange(1000, 60000)][int]$BootstrapTimeoutMilliseconds = 15000,
    [string]$EarlyExitMessage
  )
  Clear-DreamSkinStandardHandleInheritance

  $infoPath = "$StdoutPath.bootstrap-result.json"
  Remove-Item -LiteralPath $infoPath -Force -ErrorAction SilentlyContinue
  $spawnSpec = @{
    file = $NodePath
    arguments = @($ArgumentList)
    stdout = $StdoutPath
    stderr = $StderrPath
  } | ConvertTo-Json -Compress -Depth 3

  # No double quotes anywhere in the bootstrap source so it survives both the
  # argument-line quoting and node's own argv parsing intact.
  $bootstrapScript = 'const fs=require(''fs''),cp=require(''child_process'');const result={pid:0,error:null};try{const spec=JSON.parse(process.env.DREAMSKIN_DAEMON_SPAWN);const out=fs.openSync(spec.stdout,''w''),err=fs.openSync(spec.stderr,''w'');const child=cp.spawn(spec.file,spec.arguments,{stdio:[''ignore'',out,err],detached:true,windowsHide:true});child.unref();result.pid=child.pid;}catch(error){result.error=String(error&&error.stack||error);}try{fs.writeFileSync(process.env.DREAMSKIN_DAEMON_INFO,JSON.stringify(result));}catch(error){}process.exit(result.error?1:0);'
  $quotedBootstrapScript = '"' + ($bootstrapScript -replace '(\\+)$', '$1$1') + '"'

  $env:DREAMSKIN_DAEMON_SPAWN = $spawnSpec
  $env:DREAMSKIN_DAEMON_INFO = $infoPath
  $bootstrap = $null
  try {
    $bootstrap = Start-Process -FilePath $NodePath `
      -ArgumentList @('-e', $quotedBootstrapScript) -WindowStyle Hidden -PassThru
    if (-not $bootstrap.WaitForExit($BootstrapTimeoutMilliseconds)) {
      try { Stop-Process -InputObject $bootstrap -Force -ErrorAction SilentlyContinue } catch {}
      throw 'The Dream Skin daemon bootstrap did not exit in time; the daemon was not started.'
    }
  } finally {
    Remove-Item Env:DREAMSKIN_DAEMON_SPAWN -ErrorAction SilentlyContinue
    Remove-Item Env:DREAMSKIN_DAEMON_INFO -ErrorAction SilentlyContinue
  }
  if ($bootstrap.ExitCode -ne 0) {
    throw "The Dream Skin daemon bootstrap failed (exit $($bootstrap.ExitCode)); the daemon was not started."
  }

  $daemonResult = $null
  try {
    $daemonResult = Get-Content -LiteralPath $infoPath -Raw -ErrorAction Stop | ConvertFrom-Json
  } catch {
    throw 'The Dream Skin daemon bootstrap did not report a daemon identity.'
  }
  if ($daemonResult.error) {
    throw "The Dream Skin daemon could not be spawned: $($daemonResult.error)"
  }
  if (-not $daemonResult.pid -or [int]$daemonResult.pid -le 0) {
    throw 'The Dream Skin daemon bootstrap reported an invalid daemon PID.'
  }

  $daemon = $null
  $deadline = (Get-Date).AddSeconds(5)
  while ($null -eq $daemon -and (Get-Date) -lt $deadline) {
    $daemon = Get-Process -Id ([int]$daemonResult.pid) -ErrorAction SilentlyContinue
    if ($null -eq $daemon) { Start-Sleep -Milliseconds 200 }
  }
  if ($null -eq $daemon) {
    if($EarlyExitMessage){throw $EarlyExitMessage}
    throw "The Dream Skin daemon exited immediately after being spawned (pid $($daemonResult.pid)). See $StderrPath"
  }
  return $daemon
}

function Stop-DreamSkinRecordedInjector {
  param([AllowNull()][object]$State)
  if ($null -eq $State -or -not $State.injectorPid) { return $true }
  $processId = [int]$State.injectorPid
  $processHandle = Get-Process -Id $processId -ErrorAction SilentlyContinue
  if (-not $processHandle) { return $true }
  $process = Get-CimInstance Win32_Process -Filter "ProcessId = $processId" -ErrorAction SilentlyContinue
  if (-not $process) {
    if ($processHandle.HasExited) { return $true }
    throw "The recorded injector PID $processId is running, but its identity cannot be inspected. State was preserved."
  }

  # The cache is shared by logons to the same Windows account. A matching
  # executable, start time and command are not consent to stop a different
  # desktop's watcher, even after its loopback listener has disappeared.
  $currentSession=(Get-Process -Id $PID -ErrorAction Stop).SessionId
  if ($null -eq $currentSession -or $process.SessionId -ne $currentSession -or
      $processHandle.SessionId -ne $currentSession) {
    throw '记录中的主题助手不属于当前 Windows 会话，已保留原记录。'
  }

  $expectedInjector = if ($State.injectorPath) {
    "$($State.injectorPath)"
  } elseif ($State.skillRoot) {
    Join-Path "$($State.skillRoot)" 'scripts\injector.mjs'
  } else {
    $null
  }
  $processPath = Get-DreamSkinProcessExecutablePath -ProcessInfo $process
  $commandLine = "$($process.CommandLine)"
  if (-not $processPath -or -not $commandLine) {
    throw "The recorded injector PID $processId is running, but its identity cannot be inspected. State was preserved."
  }
  $isNodeExecutable = [System.IO.Path]::GetFileName("$processPath") -ieq 'node.exe'
  $nodeMatches = -not $State.nodePath -or
    (Test-DreamSkinPathEqual -Left $processPath -Right "$($State.nodePath)")
  $injectorMatches = [bool]($expectedInjector -and
    (Test-DreamSkinCommandLineToken -CommandLine $commandLine -Token $expectedInjector) -and
    (Test-DreamSkinCommandLineToken -CommandLine $commandLine -Token '--watch'))
  if ($State.port) {
    $portPattern = '(?i)(?:^|\s)--port(?:=|\s+)' + [regex]::Escape("$($State.port)") + '(?=$|\s)'
    $injectorMatches = $injectorMatches -and [regex]::IsMatch($commandLine, $portPattern)
  } else {
    $injectorMatches = $false
  }
  if ($State.browserId) {
    $browserPattern = '(?:^|\s)(?i:--browser-id)(?:=|\s+)' + [regex]::Escape("$($State.browserId)") + '(?=$|\s)'
    $injectorMatches = $injectorMatches -and [regex]::IsMatch($commandLine, $browserPattern)
  }
  try {
    $startedAt = $processHandle.StartTime.ToUniversalTime().ToString('o')
  } catch {
    if ($processHandle.HasExited) { return $true }
    throw "The recorded injector PID $processId is running, but its start time cannot be inspected. State was preserved."
  }
  $startMatches = -not $State.injectorStartedAt -or $startedAt -eq "$($State.injectorStartedAt)"
  $identityMatches = [bool]($isNodeExecutable -and $nodeMatches -and $injectorMatches -and $startMatches)

  if (-not $identityMatches) {
    throw "The recorded injector PID $processId is running, but its visible identity does not match the saved Dream Skin process. State was preserved."
  }

  Stop-Process -InputObject $processHandle -Force -ErrorAction Stop
  [void]$processHandle.WaitForExit(15000)
  if (-not $processHandle.HasExited) {
    throw "The recorded Dream Skin injector did not stop: PID $processId"
  }
  return $true
}

function Assert-DreamSkinNoReparseComponents {
  param([Parameter(Mandatory = $true)][string]$Path)
  $fullPath = [System.IO.Path]::GetFullPath($Path)
  $root = [System.IO.Path]::GetPathRoot($fullPath)
  $current = $fullPath
  while ($true) {
    if (Test-Path -LiteralPath $current) {
      $item = Get-Item -LiteralPath $current -Force -ErrorAction Stop
      if (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0) {
        throw "Managed Dream Skin path contains a junction or symbolic link: $current"
      }
    }
    $currentNormalized = $current.TrimEnd('\')
    $rootNormalized = $root.TrimEnd('\')
    if ($currentNormalized.Equals($rootNormalized, [System.StringComparison]::OrdinalIgnoreCase)) { break }
    $parent = [System.IO.Path]::GetDirectoryName($current)
    if (-not $parent -or $parent.Equals($current, [System.StringComparison]::OrdinalIgnoreCase)) { break }
    $current = $parent
  }
}

# Node hides the console with STARTF_USESHOWWINDOW / SW_HIDE. On a first
# ShowDialog the managed Visible flag can be true while the HWND is hidden.
function Show-LeafDialogWindow($Form){
  if(!('LeafVein.DialogWindow' -as [type])){
    Add-Type -Name DialogWindow -Namespace LeafVein -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("user32.dll")]
public static extern bool IsWindowVisible(System.IntPtr hwnd);
[System.Runtime.InteropServices.DllImport("user32.dll")]
public static extern bool ShowWindow(System.IntPtr hwnd, int command);
'@
  }
  if(![LeafVein.DialogWindow]::IsWindowVisible($Form.Handle)){
    [void][LeafVein.DialogWindow]::ShowWindow($Form.Handle,5)  # SW_SHOW, this dialog only
  }
  [LeafVein.DialogWindow]::IsWindowVisible($Form.Handle)
}
