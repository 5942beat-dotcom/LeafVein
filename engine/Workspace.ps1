# Public workspace mode. Only the child that this installation starts can be
# managed. Profile data and conversation state always belong to the Store app.
function Get-LeafWorkspacePaths {
  $folder=Join-Path $cache 'workspace-v1'
  $paths=[pscustomobject]@{
    Folder=$folder
    Script=Join-Path $PSScriptRoot 'scripts\workspace-session.mjs'
    Bridge=Join-Path $PSScriptRoot 'scripts\workspace-pipe.mjs'
    Status=Join-Path $folder 'status.json'
    Request=Join-Path $folder 'request.json'
    Output=Join-Path $folder 'launch.log'
    Errors=Join-Path $folder 'errors.log'
  }
  foreach($item in $paths.PSObject.Properties){Assert-DreamSkinNoReparseComponents $item.Value}
  if(![IO.File]::Exists($paths.Script) -or ![IO.File]::Exists($paths.Bridge)){
    throw '缺少原版工作区组件。请重新解压完整的叶脉安装包，未改用独立窗口。'
  }
  $paths
}

function Read-LeafWorkspaceStatus([string]$Path){
  Assert-DreamSkinNoReparseComponents $Path
  if(![IO.File]::Exists($Path)){return}
  $stream=[IO.File]::Open($Path,'Open','Read',([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
  try {
    if($stream.Length -gt 1024){throw '工作区状态文件异常。'}
    $reader=[IO.StreamReader]::new($stream,[Text.Encoding]::UTF8)
    try {$item=$reader.ReadToEnd()|ConvertFrom-Json}
    finally {$reader.Dispose()}
  } finally {$stream.Dispose()}
  if(!$item -or $item -is [array] -or $item.launch -isnot [string] -or $item.launch -cnotmatch '\A[0-9a-f]{32}\z' -or
      $item.id -isnot [string] -or $item.id -cnotmatch '\A(?:[0-9a-f]{32})?\z' -or
      ($item.app -isnot [int] -and $item.app -isnot [long]) -or
      ($item.watcher -isnot [int] -and $item.watcher -isnot [long]) -or
      $item.state -isnot [string] -or $item.app -notmatch '^[1-9][0-9]{0,9}$' -or $item.watcher -notmatch '^[1-9][0-9]{0,9}$' -or
      $item.state -cnotin 'active','pending','onboarding','unsaved','paused','hidden','failed','exited'){throw '工作区状态文件异常。'}
  $item
}

function Test-LeafWorkspaceOwner($App,$State,[string]$NodePath,[string]$Entry,$Codex){
  if(!$App -or !$State -or $State.state -notin 'active','pending','onboarding','unsaved','paused','hidden' -or
    $State.launch -cnotmatch '\A[0-9a-f]{32}\z' -or $App.ProcessId -ne $State.app -or
    !$App.CreationDate -or !$App.ParentProcessId -or $App.ParentProcessId -ne $State.watcher -or
    !(Test-DreamSkinPathEqual $App.ExecutablePath $Codex.Executable) -or
    !(Test-LeafLaunchCommand $App.CommandLine @($Codex.Executable,'--remote-debugging-pipe'))){return $false}
  $owner=Get-CimInstance Win32_Process -Filter "ProcessId=$([int]$App.ParentProcessId)" -ErrorAction Stop
  return [bool]($owner -and $owner.ProcessId -eq $App.ParentProcessId -and $null -ne $App.SessionId -and $owner.SessionId -eq $App.SessionId -and
    $owner.CreationDate -and $owner.CreationDate -le $App.CreationDate -and
    (Test-DreamSkinPathEqual $owner.ExecutablePath $NodePath) -and
    (Test-LeafLaunchCommand $owner.CommandLine @($NodePath,$Entry,$Codex.Executable,$State.launch)))
}

function Assert-LeafWorkspaceOwner($App,$State,$Paths,[string]$NodePath,$Codex){
  Assert-LeafSingleInstance $Codex $App
  if(!(Test-LeafWorkspaceOwner $App $State $NodePath $Paths.Script $Codex)){
    throw 'ChatGPT 已从另一个入口运行。请先保存工作，等任务完成，从 ChatGPT 托盘选择“退出”，再打开叶脉。没有接管或关闭原窗口。'
  }
}

function Show-LeafWorkspaceWindow($App,$State,$Paths,[string]$NodePath,$Codex) {
  $client=Get-Process -Id $App.ProcessId -ErrorAction Stop
  try {
    Assert-LeafWorkspaceOwner $App $State $Paths $NodePath $Codex
    if($client.HasExited){throw '原工作区已退出，未请求新窗口。'}
    if($client.MainWindowHandle -eq [IntPtr]::Zero){
      # Same user, same Store executable, argument-free single-instance activation.
      # We never connect to the activation process or change a hidden HWND.
      $timer=[Diagnostics.Stopwatch]::StartNew()
      $null=Start-DreamSkinCodexDirect -Codex $Codex -Arguments @() -Activation
      do {
        if($client.WaitForExit(100)){throw '原工作区已退出，未连接其他进程。'}
        $client.Refresh()
      }while($client.MainWindowHandle -eq [IntPtr]::Zero -and $timer.ElapsedMilliseconds -lt 6500)
      if($client.MainWindowHandle -eq [IntPtr]::Zero){throw '未能唤回原工作区，请从 ChatGPT 原生托盘打开。'}
      Assert-LeafWorkspaceOwner $App $State $Paths $NodePath $Codex
    }
    if($client.HasExited){throw '原窗口已退出。'}
    Show-LeafVeinTrialWindow $App
  } finally {$client.Dispose()}
}

function Get-LeafWorkspaceEarlyExitMessage {
  '工作区助手提前退出。请检查 ChatGPT 的启动提示，未改用独立窗口。'
}

function Wait-LeafWorkspaceState($Paths,[string]$Launch,[string]$RequestId,$Codex,[string]$NodePath,$Job,$Instance) {
  $timer=[Diagnostics.Stopwatch]::StartNew()
  $limit=if($Job){46000}else{11500}
  $watcher=if($Job){$Job.Id}else{$Instance.ParentProcessId}
  # Get-Process may lose the exit code unless we hold the handle while the helper runs.
  if($Job -is [Diagnostics.Process]){
    try {$null=$Job.Handle}
    catch [InvalidOperationException] { } # Already exited. Check for a matching reply below.
    catch [ComponentModel.Win32Exception] { } # Its exit code may be unavailable.
  }
  function Read-LeafWorkspaceReply {
    $reply=Read-LeafWorkspaceStatus $Paths.Status
    if(!$reply -or $reply.launch -cne $Launch -or $reply.watcher -ne $watcher -or $reply.id -cne $RequestId){return}
    if($reply.state -ceq 'failed'){throw '工作区连接失败。叶脉未关闭 ChatGPT，也未改用独立窗口。'}
    if($reply.state -ceq 'exited'){throw '工作区连接已结束。ChatGPT 已正常退出，未改用独立窗口。'}
    return $reply
  }
  function Assert-LeafWatcherRunning {
    if($Job -and $Job.HasExited){
      # The watcher may have published its final status since the last poll.
      $null=Read-LeafWorkspaceReply
      # Only workspace-session.mjs reports this private permission failure code.
      if($Job.PSObject.Properties['ExitCode'] -and $Job.ExitCode -eq 0x4c57){
        throw '工作区助手无法写入状态目录，尚未启动 ChatGPT。请检查磁盘空间和设备策略。诊断码 LV-W-STORAGE'
      }
      if($Job.PSObject.Properties['ExitCode'] -and $Job.ExitCode -eq 0x4c56){
        throw '叶脉直接启动 ChatGPT 时权限不足。未改用独立窗口。'
      }
      throw (Get-LeafWorkspaceEarlyExitMessage)
    }
  }
  $waiting=$null
  do{
    $s=Read-LeafWorkspaceReply
    Assert-LeafWatcherRunning
    if($s){
      if(!$Instance){
        $roots=@(Get-LeafAppRoots $Codex)
        if($roots.Count -ne 1){throw '无法确认唯一 ChatGPT 实例，未连接其他窗口。'}
        $Instance=$roots[0]
        Assert-LeafWorkspaceOwner $Instance $s $Paths $NodePath $Codex
      }
      $waiting=$s
      if($s.state -ne 'pending'){break}
    }
    Start-Sleep -Milliseconds 180
  }while($timer.ElapsedMilliseconds -lt $limit)
  Assert-LeafWatcherRunning
  if($waiting){
    Assert-LeafWorkspaceOwner $Instance $waiting $Paths $NodePath $Codex
    Assert-LeafWatcherRunning
    return $waiting
  }
  throw '没有收到本次工作区请求的确认。请检查 ChatGPT 窗口，未改用独立窗口。'
}

# The ZIP and self-extracting EXE ship the same compiled workspace broker.
# An unbuilt source tree retains the direct script entry and its ownership checks.
function Get-LeafPackageWorkspace([string]$NodePath,$Client) {
  $launcher=Join-Path (Split-Path -Parent $PSScriptRoot) 'LeafVein.exe'
  if(![IO.File]::Exists($launcher)){
    $runtime=Join-Path (Split-Path -Parent $PSScriptRoot) 'runtime\node.exe'
    if([IO.File]::Exists($runtime)){throw '未找到叶脉启动器，请重新解压完整包。'}
    return
  }
  Assert-DreamSkinNoReparseComponents $launcher
  $assembly=[Reflection.Assembly]::LoadFile($launcher)
  $type=$assembly.GetType('LeafVein.WorkspaceEntry',$true)
  $type::ForPackage($Client.Executable,$NodePath,$cache)
}

function Invoke-LeafWorkspace([string]$Action,[string]$Meter,[string]$ImageFile,$Setup=$null,$ThemeChange=$null) {
  if($env:CODEX_ELECTRON_USER_DATA_PATH){throw '检测到自定义用户数据目录。为保护原工作区，已取消操作。'}
  Assert-DreamSkinCodexDirectLaunchTarget $codex
  $mayLaunch=$Action -in 'Open','Apply','Default'
  $usageCheck=$null
  $cli=$null
  try {
    # A process name is only a scheduling hint. Always run the full Store
    # and ownership checks below, even when this snapshot was empty.
    if($mayLaunch -and $Meter -eq 'On' -and !(Get-Process -Name ChatGPT -ErrorAction SilentlyContinue)){
      $usageCheck=Start-LeafUsageCheck $codex
    }
    $node=Get-LeafNode
    $native=Get-LeafPackageWorkspace $node $codex
    if($native){
      $owned=$native.OwnedProcess()
    }else{
      $paths=Get-LeafWorkspacePaths
      $apps=@(Get-LeafAppRoots $codex)
      if($apps.Count -gt 1){throw '同时检测到多个 ChatGPT 主实例。请保存任务，从托盘退出后再操作。未接管任何窗口。'}
      $owned=$apps.Count
    }
    if(!$owned -and $mayLaunch){
      $null=Initialize-LeafTheme -Root $cache -Templates $templates -ImageFile $ImageFile -UseDefault:($Action -eq 'Default') -Transaction $ThemeChange
      if($Meter -eq 'On'){
        $cli=if($usageCheck){Receive-LeafUsageCheck $usageCheck}else{Get-LeafVeinUsageClient $codex}
        if(!$cli){Write-Warning '未能验证额度组件，本次跳过查询，继续打开工作区。'}
      }
    }
  } finally {if($usageCheck){$usageCheck.Worker.Dispose()}}
  if($owned){
    if(!$native){
      $app=$apps[0]
      $state=Read-LeafWorkspaceStatus $paths.Status
      Assert-LeafWorkspaceOwner $app $state $paths $node $codex
    }
    if($Action -in 'Apply','Default'){
      $null=Initialize-LeafTheme -Root $cache -Templates $templates -ImageFile $ImageFile -UseDefault:($Action -eq 'Default') -Transaction $ThemeChange
    }
    if($native){
      $ack=[pscustomobject]@{state=$native.Control($owned,$Action)}
    }else{
      if($Action -eq 'Open'){Show-LeafWorkspaceWindow $app $state $paths $node $codex}
      $command=switch($Action){'Restore'{'pause'} 'Check'{'check'} default{'resume'}}
      $request=[guid]::NewGuid().ToString('N')
      $data=@{action=$command;launch=$state.launch;id=$request}|ConvertTo-Json -Compress
      Write-LeafBytes $paths.Request ([Text.Encoding]::UTF8.GetBytes($data))
      $ack=Wait-LeafWorkspaceState $paths $state.launch $request $codex $node $null $app
    }
    if($Action -eq 'Restore'){
      if($ack.state -ne 'paused'){throw '未确认主题已暂停。'}
      Write-Host '已暂停叶脉主题，ChatGPT 与任务继续运行。再次打开叶脉可恢复。完全退出请使用 ChatGPT 原生托盘。'
      return
    }
    if($ack.state -eq 'paused'){throw '叶脉主题已暂停。运行 Start.cmd 可恢复。'}
    if($Action -eq 'Check' -and $ack.state -ne 'active'){throw '已连接原版应用，但尚未确认工作区和主题。请先打开主窗口并完成登录。'}
  } else {
    if($Action -eq 'Restore'){Write-Host '没有正在运行的 ChatGPT，未执行退出操作。';return}
    if($Action -eq 'Check'){throw '没有正在运行的原版工作区。'}
    $firstRun=if($Setup){$Setup.Payload}else{$choice.Preferences}
    if($native){
      $ack=[pscustomobject]@{state=$native.StartPrepared($cli,$firstRun)}
    }else{
      if($cli){$env:LEAFVEIN_USAGE_CLI=$cli}
      $check=& $node $injector --check-payload --theme-dir $active
      if($LASTEXITCODE -ne 0 -or !(($check -join '')|ConvertFrom-Json).pass){throw '主题资源验证失败。'}
      [void][IO.Directory]::CreateDirectory($paths.Folder)
      $launch=[guid]::NewGuid().ToString('N')
      Assert-LeafSingleInstance $codex
      $job=Start-DreamSkinDetachedNodeDaemon -FirstRun $firstRun -NodePath $node -ArgumentList @($paths.Script,$codex.Executable,$launch) -StdoutPath $paths.Output -StderrPath $paths.Errors -EarlyExitMessage (Get-LeafWorkspaceEarlyExitMessage)
      try {$ack=Wait-LeafWorkspaceState $paths $launch '' $codex $node $job $null}
      finally {$job.Dispose()}
    }
    if($Setup){$Setup.Launched=$true;$Setup.Pending=$ack.state -eq 'pending'}
  }
  if($native -and $native.LogUnavailable){Write-Warning '本次未能保存诊断日志。诊断码 LV-W-LOG'}
  if($native -and $native.IdentityUnavailable -and $Action -eq 'Check'){Write-Warning '当前进程缺少商店主应用身份，Skydive 可能不可用。请检查应用执行别名 chatgpt-desktop.exe。诊断码 LV-W-IDENTITY'}
  if($Action -in 'Apply','Default' -and $ack.state -ne 'active'){
    throw '工作区尚未确认新壁纸。请完成登录，进入工作区后再试。'
  }
  if($ack.state -eq 'active'){Write-Host '已确认原版窗口中的叶脉主题。再次打开叶脉可唤回，完全退出请使用 ChatGPT 原生托盘。'}
  else{Write-Warning '已连接原版应用，尚未确认工作区。请完成登录并进入工作区后运行 Check.cmd。'}
}
