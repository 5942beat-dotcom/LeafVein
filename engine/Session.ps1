# Windows PowerShell keeps ISO timestamps as strings. PowerShell 7 can
# deserialize them as dates. Compare the exact UTC ticks used by the watcher,
# never a culture-specific display string or an approximate time.
function ConvertFrom-LeafStateRecord([string]$Json){
  $state=$Json | ConvertFrom-Json
  if($state.injectorStartedAt -is [datetime]){
    if($state.injectorStartedAt.Kind -ne [DateTimeKind]::Utc){throw '无法核实主题助手的启动时间。'}
    $state.injectorStartedAt=$state.injectorStartedAt.ToString('o',[Globalization.CultureInfo]::InvariantCulture)
  }
  return $state
}

function Get-LeafIsolatedArguments {
  @('--remote-debugging-address=127.0.0.1',"--remote-debugging-port=$port","--user-data-dir=$managed")
}
function Get-ProfileOwner {
  # Both released editions use this fixed argument list. Check the actual
  # session as well as the command, even for a direct Check or Restore.
  $tokens=@($codex.Executable)+(Get-LeafIsolatedArguments)
  $matched=@(Get-LeafAppRoots $codex | Where-Object {
    Test-LeafLaunchCommand $_.CommandLine $tokens
  })
  $listeners=@(Get-DreamSkinPortListeners -Port $port)
  if ($matched.Count -gt 1 -or ($listeners.Count -and ($matched.Count -ne 1 -or
      @($listeners | Where-Object {$_.LocalAddress -ne '127.0.0.1' -or $_.OwningProcess -ne $matched[0].ProcessId}).Count -gt 0))){
    throw '端口或窗口归属不符，已停止。'
  }
  if($matched.Count -eq 1){return $matched[0]}
}
function Test-ManagedReady($target) {
  if(!$target){return $false}
  $now=Get-ProfileOwner
  if(!$now -or $now.ProcessId -ne $target.ProcessId -or $now.CreationDate -ne $target.CreationDate){return $false}
  return $null -ne (Get-DreamSkinVerifiedCdpIdentity -Port $port -Codex $codex -ExpectedPid $target.ProcessId)
}
function Get-LeafOwnerKey($client) {
  if(!$client -or $client.HasExited){throw '叶脉窗口已退出。'}
  return "$($client.Id)-$($client.StartTime.ToFileTimeUtc())"
}
function Get-LeafIdentity($target,[switch]$OwnerOnly){
  $now=Get-ProfileOwner
  if(!$target -or !$now -or $now.ProcessId -ne $target.ProcessId -or $now.CreationDate -ne $target.CreationDate){return}
  return Get-DreamSkinVerifiedCdpIdentity -Port $port -Codex $codex -ExpectedPid $target.ProcessId -OwnerOnly:$OwnerOnly
}
function Open-LeafWindow($target,$argsApp){
  $client=Get-Process -Id $target.ProcessId
  try {
    $hidden=$client.MainWindowHandle -eq [IntPtr]::Zero
    $identity=Get-LeafIdentity $target -OwnerOnly:$hidden
    if(!$identity){throw '没有可验证的主题窗口。请运行 Restore.cmd 检查独立窗口。'}
    if($hidden){
      # Ask the original app to activate its own window. Never unhide an
      # arbitrary HWND, or attach to another instance if the original exits.
      Assert-LeafSingleInstance $codex $target
      $current=$null
      $timer=[Diagnostics.Stopwatch]::StartNew()
      $null=Start-DreamSkinCodexDirect -Codex $codex -Arguments $argsApp -Activation
      do {
        Start-Sleep -Milliseconds 100
        $client.Refresh()
        if($client.HasExited){break}
        if($client.MainWindowHandle -ne [IntPtr]::Zero){
          $current=Get-LeafIdentity $target
          if($current){break}
        }
      } while($timer.ElapsedMilliseconds -lt 6000)
      if(!$current -or $identity.BrowserId -cne $current.BrowserId -or $client.HasExited){
        throw '未能唤回原窗口，请使用 ChatGPT 原生托盘打开，或运行 Restore.cmd 检查。'
      }
      Assert-LeafSingleInstance $codex $target
      $identity=$current
    }
    Show-LeafVeinTrialWindow $target
    return $identity
  } finally {$client.Dispose()}
}
function Stop-LeafWindow($target){
  # The native tray owns graceful quit, including unsaved work prompts.
  # Neither closing an HWND nor closing Chromium pages quits this app.
  # Restore is an explicit recovery action, scoped to this one process.
  $p=Get-Process -Id $target.ProcessId -ErrorAction SilentlyContinue
  if($p){
    try {
      $now=Get-ProfileOwner
      if(!$p.HasExited -and (!$now -or $now.ProcessId -ne $p.Id -or $now.CreationDate -ne $target.CreationDate)){
        throw '原来的独立实例已变化，未退出任何实例。'
      }
      if(!$p.HasExited -and !$p.WaitForExit(750)){
        $question='请先保存工作，再从任务栏右下角右键 ChatGPT，选择「退出」。'
        $question+=[Environment]::NewLine+[Environment]::NewLine+'仅在无法正常退出时使用「强制结束」。独立窗口中未保存的内容可能丢失。选「保留窗口」可取消本次操作。'
        $force=$ConfirmClose -or (Show-LeafQuestion $question 'YesNo') -eq 'Yes'
        if(!$force -and !$p.HasExited){return $false}
        if(!$p.HasExited){
          $now=Get-ProfileOwner
          if(!$p.HasExited -and (!$now -or $now.ProcessId -ne $p.Id -or $now.CreationDate -ne $target.CreationDate)){
            throw '确认期间独立实例已变化，未强制退出。'
          }
          if(!$p.HasExited){
            Stop-Process -InputObject $p -Force -ErrorAction Stop
          }
          if(!$p.WaitForExit(11000)){throw '原实例尚未退出，请检查 ChatGPT 的退出提示。'}
        }
      }
    } finally {$p.Dispose()}
  }
  if(!(Wait-DreamSkinPortAvailable -Port $port -TimeoutSeconds 6) -or (Get-ProfileOwner)){throw '尚未确认独立实例和调试端口已关闭。'}
  return $true
}
function Set-LeafTaskbarIdentity($target,[switch]$Starting) {
  $client=Get-Process -Id $target.ProcessId -ErrorAction Stop
  try {
    # CIM timestamps have microsecond precision. Pin the process and compare
    # the original CIM identity against a fresh one, not a FILETIME.
    $now=Get-ProfileOwner
    if(!$now -or $now.ProcessId -ne $client.Id -or $now.CreationDate -ne $target.CreationDate){
      throw '原窗口已退出，未更改图标。'
    }
    # The renderer can be ready slightly before the top-level HWND is
    # visible. The watcher is already running and can play the opening.
    if($Starting -and $client.MainWindowHandle -eq [IntPtr]::Zero){
      $timer=[Diagnostics.Stopwatch]::StartNew()
      while($timer.ElapsedMilliseconds -lt 3000 -and !$client.WaitForExit(100)){
        $client.Refresh()
        if($client.MainWindowHandle -ne [IntPtr]::Zero){break}
      }
    }
    $handle=$client.MainWindowHandle
    if($handle -eq [IntPtr]::Zero){return}
    if(!('LeafVein.WindowIdentity' -as [type])){
      Add-Type -Path (Join-Path $PSScriptRoot 'Shell.cs') -ErrorAction Stop
    }
    [void][LeafVein.WindowIdentity]::Apply($client,$handle,$codex.AppUserModelId)
  } finally {$client.Dispose()}
}
function Show-LeafVeinTrialWindow($target) {
  # Use only the verified trial PID. General package activation may select the daily window.
  $handle=(Get-Process -Id $target.ProcessId -ErrorAction Stop).MainWindowHandle
  if($handle -eq [IntPtr]::Zero){return}
  if(!('LeafVein.TrialWindow' -as [type])){
    Add-Type -Namespace LeafVein -Name TrialWindow -MemberDefinition @'
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint owner);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h, int command);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
'@
  }
  [uint32]$windowPid=0
  if(![LeafVein.TrialWindow]::GetWindowThreadProcessId($handle,[ref]$windowPid) -or
      $windowPid -ne $target.ProcessId){throw '试用窗口归属发生变化，已停止。'}
  if([LeafVein.TrialWindow]::IsIconic($handle)){
    [void][LeafVein.TrialWindow]::ShowWindowAsync($handle,9)
  }
  if([LeafVein.TrialWindow]::GetForegroundWindow() -ne $handle){
    [void][LeafVein.TrialWindow]::SetForegroundWindow($handle)
  }
}
# This worker only inspects the bundled CLI signature. It never runs the
# CLI, changes consent or reads an account. The caller owns the runspace.
function Start-LeafUsageCheck($Client) {
  $worker=$null
  try {
    $worker=[PowerShell]::Create()
    [void]$worker.AddScript((Get-Command Get-LeafVeinUsageClient -CommandType Function).Definition).AddArgument($Client)
    $pending=$worker.BeginInvoke()
    return [pscustomobject]@{Worker=$worker;Pending=$pending}
  } catch {
    if($worker){$worker.Dispose()}
    return $null
  }
}

function Receive-LeafUsageCheck($Check) {
  if(!$Check){return}
  try {$Check.Worker.EndInvoke($Check.Pending) | Select-Object -First 1}
  catch {return $null}
}

function Get-LeafVeinUsageClient {
  param([object]$Codex)
  $ErrorActionPreference='Stop'
  # Resolve only the signed CLI beside the verified desktop app. A missing
  # component leaves the label unavailable, without blocking the wallpaper.
  if($Codex.AppUserModelId -cne 'OpenAI.Codex_2p2nqsd0c76g0!App'){return}
  $candidate=Join-Path ([IO.Path]::GetDirectoryName($Codex.Executable)) 'resources\codex.exe'
  try {
    if(!(Test-Path -LiteralPath $candidate -PathType Leaf -ErrorAction Stop)){return}
    $signature=Get-AuthenticodeSignature -LiteralPath $candidate -ErrorAction Stop
  } catch {
    # CLI verification is optional. Never hand the watcher an unverified path.
    return
  }
  if($signature.Status -eq 'Valid' -and $signature.SignerCertificate.Subject -match 'CN="?OpenAI( OpCo)?[,"]'){
    return $candidate
  }
}
