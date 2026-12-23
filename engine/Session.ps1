function Get-ProfileOwner {
  $roots=@(Get-DreamSkinCodexProcesses -Codex $codex | Where-Object { $_.CommandLine -and $_.CommandLine -notmatch '--type=' })
  $matched=@($roots | Where-Object {
    (Test-DreamSkinCommandLineToken -CommandLine $_.CommandLine -Token "--user-data-dir=$managed") -and
    (Test-DreamSkinCommandLineToken -CommandLine $_.CommandLine -Token "--remote-debugging-port=$port") -and
    (Test-DreamSkinCommandLineToken -CommandLine $_.CommandLine -Token '--remote-debugging-address=127.0.0.1')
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
function Test-LeafTray($client,[switch]$Wake) {
  $name='Local\LeafVein-Tray-v1-'+(Get-LeafOwnerKey $client)
  $signal=$null
  if(![Threading.EventWaitHandle]::TryOpenExisting($name,[ref]$signal)){return $false}
  try {
    if($Wake){[void]$signal.Set()}
    return $true
  } finally {$signal.Dispose()}
}
function Show-LeafTrayWindow($client) {
  # CloseMainWindow and the desktop launcher both need a visible HWND.
  $client.Refresh()
  if($client.MainWindowHandle -ne [IntPtr]::Zero -or !(Test-LeafTray $client -Wake)){return}
  $wake=[Diagnostics.Stopwatch]::StartNew()
  do {
    Start-Sleep -Milliseconds 35
    $client.Refresh()
    if($client.HasExited){throw '原来的叶脉窗口已退出。'}
  } while($client.MainWindowHandle -eq [IntPtr]::Zero -and $wake.ElapsedMilliseconds -lt 500)
}
function Start-LeafTray($target) {
  $client=Get-Process -Id $target.ProcessId -ErrorAction Stop
  try {
    if(Test-LeafTray $client){return}
    $entry=Join-Path $PSScriptRoot 'LeafVein.Tray.exe'
    Assert-DreamSkinNoReparseComponents $entry
    $argsTray=@((Get-LeafOwnerKey $client),$client.Path)
    if(![IO.File]::Exists($entry)){
      $dev=Join-Path $PSScriptRoot 'Tray.ps1'
      Assert-DreamSkinNoReparseComponents $dev
      if(![IO.File]::Exists($dev)){throw '缺少托盘助手，请重新解压完整的叶脉发行包。'}
      $entry=Join-Path ([Environment]::GetFolderPath('System')) 'WindowsPowerShell\v1.0\powershell.exe'
      $argsTray=@('-NoLogo','-NoProfile','-STA','-WindowStyle','Hidden','-File',$dev)+$argsTray
    }
    Start-Process -FilePath $entry -WindowStyle Hidden -ArgumentList (ConvertTo-DreamSkinArgumentLine $argsTray) -ErrorAction Stop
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
function Get-LeafVeinUsageClient {
  param([object]$Codex)
  $ErrorActionPreference='Stop'
  # Resolve only the signed CLI beside the verified desktop app. A missing
  # component leaves the label unavailable, without blocking the wallpaper.
  if($Codex.AppUserModelId -cne 'OpenAI.Codex_2p2nqsd0c76g0!App'){return}
  $candidate=Join-Path ([IO.Path]::GetDirectoryName($Codex.Executable)) 'resources\codex.exe'
  if(!(Test-Path -LiteralPath $candidate -PathType Leaf)){return}
  $signature=Get-AuthenticodeSignature -LiteralPath $candidate
  if($signature.Status -eq 'Valid' -and $signature.SignerCertificate.Subject -match 'CN="?OpenAI( OpCo)?[,"]'){
    return $candidate
  }
}
