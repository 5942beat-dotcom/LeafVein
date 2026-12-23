# LeafVein for Windows x64. No writes to the installation or the normal profile.
[CmdletBinding(SupportsShouldProcess=$true)]
param(
  [ValidateSet('Open','Apply','Default','Settings','Check','Restore','Doctor')]
  [string]$Action='Open',
  [ValidateSet('Ask','On','Off')][string]$Meter='Ask',
  [string]$ImageFile,
  [switch]$AcknowledgeLocalDebugging,
  [switch]$ConfirmClose,
  [ValidatePattern('^[0-9]+-[0-9]+$')][string]$ExpectedOwner
)
$ErrorActionPreference='Stop'
# Windows PowerShell 5.1 propagates -WhatIf to Get-FileHash. Its internal
# pipeline then returns no digest. Decide before loading the desktop modules.
if($WhatIfPreference -or $Action -notin 'Doctor','Check'){
  $operation=switch($Action){
    'Restore' {'退出独立主题窗口'}
    'Settings' {'设置额度显示'}
    'Doctor' {'检查运行环境'}
    'Check' {'验证主题状态'}
    'Apply' {'导入壁纸并加载主题'}
    'Default' {'恢复内置壁纸并加载主题'}
    default {'加载本机主题'}
  }
  if(!$PSCmdlet.ShouldProcess('LeafVein',$operation)){return}
}
$ProgressPreference='SilentlyContinue'
$env:NODE_OPTIONS=''
$env:LEAFVEIN_USAGE_CLI=''
$env:NODE_USE_ENV_PROXY=''
. (Join-Path $PSScriptRoot 'Windows.ps1')
. (Join-Path $PSScriptRoot 'Theme.ps1')
. (Join-Path $PSScriptRoot 'Session.ps1')
$root=Split-Path -Parent $PSScriptRoot
$templates=Join-Path $root 'themes'
$cache=Join-Path $env:LOCALAPPDATA 'LeafVein'
$managed=Join-Path $cache 'profile'
$active=Join-Path $cache 'active'
$pref=Join-Path $cache 'consent-v1.txt'
$record=Join-Path $cache 'running.json'
$port=9437
$injector=Join-Path $PSScriptRoot 'scripts\injector.mjs'

function Get-LeafNode {
  $node=Join-Path $root 'runtime\node.exe'
  if(Test-Path -LiteralPath $node -PathType Leaf){
    if((Get-FileHash -LiteralPath $node -Algorithm SHA256).Hash -ine '48d1892809ac34d21aed7b21b3fbf6d6a4273b34a6637215e02f2d8fcefcb38e'){
      throw '随包的 Node.js 校验失败，请重新下载完整的 Windows 发行包。'
    }
  } else {
    $node=(Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
    if(!$node){throw '源码版需要 Node.js 22.4+。也可以下载含运行环境的 Windows x64 ZIP。'}
  }
  $sig=Get-AuthenticodeSignature -LiteralPath $node
  if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'CN=OpenJS Foundation'){
    throw '无法核验 Node.js 的 OpenJS 签名。'
  }
  if([version]((& $node --version).TrimStart('v')) -lt [version]'22.4.0'){throw '请使用 Node.js 22.4 或更高版本。'}
  return $node
}
function Read-LeafState {
  if(!(Test-Path -LiteralPath $record -PathType Leaf)){return}
  Assert-DreamSkinNoReparseComponents $record
  $st=Get-Content -LiteralPath $record -Encoding UTF8 -Raw | ConvertFrom-Json
  if($st.profilePath -ine $managed -or $st.port -ne $port -or !$st.injectorPath -or !$st.injectorStartedAt -or
     !$st.nodePath -or !$st.injectorPid -or !(Test-DreamSkinBrowserId $st.browserId)){
    throw 'LeafVein 会话记录不完整，已停止。'
  }
  return $st
}
function Show-LeafQuestion($text,$buttons){
  Add-Type -AssemblyName System.Windows.Forms
  $initial=if($buttons -eq 'YesNo'){'Button2'}else{'Button1'}
  return [System.Windows.Forms.MessageBox]::Show($text,'LeafVein',[System.Windows.Forms.MessageBoxButtons]$buttons,
    [System.Windows.Forms.MessageBoxIcon]::Information,[System.Windows.Forms.MessageBoxDefaultButton]$initial)
}
function Get-LeafIdentity($target){
  $now=Get-ProfileOwner
  if(!$target -or !$now -or $now.ProcessId -ne $target.ProcessId -or $now.CreationDate -ne $target.CreationDate){return}
  return Get-DreamSkinVerifiedCdpIdentity -Port $port -Codex $codex -ExpectedPid $target.ProcessId
}
function Open-LeafWindow($target,$argsApp){
  $client=Get-Process -Id $target.ProcessId
  $identity=Get-LeafIdentity $target
  if(!$identity){throw '没有可验证的主题窗口。请运行 Restore.cmd 检查并关闭独立窗口。'}
  # A tray-hidden window is still alive. Ask its owner to show it before
  # falling back to app activation for a window actually closed by ChatGPT.
  Show-LeafTrayWindow $client
  if($client.MainWindowHandle -eq [IntPtr]::Zero){
    # A closed window can leave its owner in the tray. Wait only for the
    # original process to present a window, not a fixed delay per click.
    $null=Start-DreamSkinCodexDirect -Codex $codex -Arguments $argsApp
    $timer=[Diagnostics.Stopwatch]::StartNew()
    do {
      Start-Sleep -Milliseconds 80
      $client.Refresh()
    } while(!$client.HasExited -and $client.MainWindowHandle -eq [IntPtr]::Zero -and $timer.ElapsedMilliseconds -lt 6000)
    $current=Get-LeafIdentity $target
    if(!$current -or $identity.BrowserId -cne $current.BrowserId -or $client.HasExited -or
       $client.MainWindowHandle -eq [IntPtr]::Zero){throw '未能唤回原来的叶脉窗口。'}
    $identity=$current
  }
  Show-LeafVeinTrialWindow $target
  return $identity
}
function Test-LeafRender($identity,[switch]$Starting){
  # A cold app can replace its initial surface while the theme attaches.
  # Verification returns as soon as the expected revision is ready.
  $timeout=if($Starting){42000}else{12000}
  $out=& $node $injector --verify --port $port --browser-id $identity.BrowserId --theme-dir $active --timeout-ms $timeout
  if(!$out){return $false}
  $report=($out -join [Environment]::NewLine)|ConvertFrom-Json
  foreach($item in @($report.targets)){
    $r=$item.result
    if($r.pass -and $r.installed -and $r.revision -and $r.revision -ceq $r.expectedRevision -and
     $r.themeId -ceq 'leafvein' -and $r.stylePresent -and $r.mediaType -ceq 'image' -and
     $r.readiness.windowPass -and $r.readiness.structurePass -and $r.readiness.viewportPass -and
     ($r.readiness.documentPass -or $r.readiness.visibilityDeferred)){return $true}
  }
  return $false
}
function Stop-LeafWindow($target){
  # Keep a handle to the original PID. Never close anything by executable name.
  $p=Get-Process -Id $target.ProcessId -ErrorAction Stop
  $now=Get-ProfileOwner
  if(!$now -or $p.HasExited -or $now.ProcessId -ne $p.Id -or $now.CreationDate -ne $target.CreationDate){
    throw '窗口已变化，未退出任何实例。'
  }
  Show-LeafTrayWindow $p
  [void]$p.CloseMainWindow()
  if(!$p.WaitForExit(4500)){
    $force=$ConfirmClose -or (Show-LeafQuestion '主题窗口仍驻留在后台。只结束这个独立窗口来关闭调试端口？该窗口内未保存的内容可能丢失。' 'YesNo') -eq 'Yes'
    if(!$force){throw '窗口仍在后台，调试端口可能仍然开启。'}
    $now=Get-ProfileOwner
    if(!$p.HasExited -and $now -and $now.ProcessId -eq $p.Id -and $now.CreationDate -eq $target.CreationDate){
      Stop-Process -InputObject $p -Force -ErrorAction Stop
      if(!$p.WaitForExit(11000)){throw '主题窗口仍在退出。请稍后再运行 Restore.cmd。'}
    }
  }
  if(!(Wait-DreamSkinPortAvailable -Port $port -TimeoutSeconds 6) -or (Get-ProfileOwner)){throw '尚未确认独立窗口和调试端口已关闭。'}
}
function Select-LeafImage {
  Add-Type -AssemblyName System.Windows.Forms
  $d=New-Object System.Windows.Forms.OpenFileDialog
  try {
    $d.Title='选择 Studio 导出的 4K 壁纸'
    $d.Filter='LeafVein PNG (*.png)|*.png'
    $d.CheckFileExists=$true
    if($d.ShowDialog() -eq 'OK'){return $d.FileName}
  } finally { $d.Dispose() }
}

Assert-DreamSkinNoReparseComponents $managed
$codex=Get-DreamSkinCodexInstall
if($codex.AppUserModelId -cne 'OpenAI.Codex_2p2nqsd0c76g0!App' -or
    (Get-AuthenticodeSignature -LiteralPath $codex.Executable).Status -ne 'Valid'){throw '无法验证商店应用与签名。'}
$lock=[Threading.Mutex]::new($false,'Local\LeafVein-Lifecycle-v1')
$held=$false
try {
  try {$held=$lock.WaitOne(0)} catch [Threading.AbandonedMutexException] {$held=$true}
  if(!$held){throw 'LeafVein 正在处理另一个操作，请稍后重试。'}
  $target=Get-ProfileOwner
  if($ExpectedOwner -and (!$target -or (Get-LeafOwnerKey (Get-Process -Id $target.ProcessId)) -cne $ExpectedOwner)){
    throw '原来的叶脉窗口已退出，未操作其他窗口。'
  }
  if($Action -eq 'Restore'){
    if($target){
      if(!$ConfirmClose -and (Show-LeafQuestion '请先保存工作。只退出 LeafVein 的独立窗口，保留日常 ChatGPT 窗口？' 'YesNo') -ne 'Yes'){return}
      Stop-LeafWindow $target
    }
    if((Get-ProfileOwner) -or !(Test-DreamSkinPortAvailable $port)){throw '调试连接尚未关闭。'}
    # The watcher exits with the browser identity. Stop a straggler only
    # after verifying the saved executable, arguments, start time and port.
    $previous=Read-LeafState
    if($previous){
      $proc=Get-Process -Id $previous.injectorPid -ErrorAction SilentlyContinue
      if($proc -and (Get-DreamSkinProcessStartedAt $proc.Id) -ceq $previous.injectorStartedAt -and !$proc.WaitForExit(3000)){
        if(!(Stop-DreamSkinRecordedInjector $previous)){throw '主题助手仍在运行。'}
      }
      [IO.File]::Delete($record)
    }
    Write-Host '独立主题窗口已关闭，9437 已释放。个人设置和本机登录状态已保留。'
    return
  }
  if($Action -in 'Doctor','Check'){
    $node=Get-LeafNode
    $cli=Get-LeafVeinUsageClient $codex
  }
  if($Action -eq 'Doctor'){
    [pscustomobject]@{App=$codex.Version;Node=(& $node --version);QuotaAvailable=[bool]$cli;
     Artwork=(Test-Path -LiteralPath (Join-Path $templates 'background.png'));OwnWindow=[bool]$target;Port=$port}
    return
  }
  if($Action -eq 'Check'){
    $id=Get-LeafIdentity $target
    if(!$id){throw '没有检测到 LeafVein 的独立窗口。'}
    $state=Read-LeafState
    if($state.meter){$env:LEAFVEIN_USAGE_CLI=$cli}
    if($state.browserId -cne $id.BrowserId -or !(Test-LeafRender $id)){throw '未能确认主题已生效。'}
    Write-Host '已验证 LeafVein 页面、资源和版本。'
    return
  }
  if($Action -eq 'Apply' -and !$ImageFile){$ImageFile=Select-LeafImage;if(!$ImageFile){return}}
  if($ImageFile -and $Action -ne 'Apply'){throw '仅 Apply 可指定图片。'}
  if($Action -eq 'Settings' -and $target){throw '请先运行 Restore.cmd 退出独立主题窗口，再设置额度开关。'}
  Assert-DreamSkinNoReparseComponents $pref
  if($Meter -eq 'Ask' -and $Action -ne 'Settings' -and [IO.File]::Exists($pref)){
    $value=[IO.File]::ReadAllText($pref).Trim()
    if($value -in 'On','Off'){$Meter=$value}
  }
  if($Meter -eq 'Ask' -or (!$AcknowledgeLocalDebugging -and ![IO.File]::Exists($pref))){
    $question='这会打开独立的 ChatGPT 主题窗口。窗口开启时，本机其他程序可能通过 127.0.0.1:9437 读取或控制页面。用完请运行 Restore.cmd。'
    $question+=[Environment]::NewLine+[Environment]::NewLine+'要用本机已登录的 Codex CLI 显示剩余额度吗？选择“是”只读取额度，选择“否”仅启用壁纸，“取消”退出。以后可用 Settings.cmd 更改。'
    $answer=Show-LeafQuestion $question 'YesNoCancel'
    if($answer -eq 'Cancel'){return}
    $Meter=if($answer -eq 'Yes'){'On'}else{'Off'}
  }
  [void][IO.Directory]::CreateDirectory($cache)
  if($Action -eq 'Settings'){
    Write-LeafBytes $pref ([Text.Encoding]::ASCII.GetBytes($Meter))
    Write-Host '设置已保存。请运行 Start.cmd。'
    return
  }
  $previous=Read-LeafState
  if($target -and $previous -and $previous.injectorPath -ine $injector){
    throw '另一份 LeafVein 正在运行，请先使用原目录的 Restore.cmd。'
  }
  $argsApp=@('--remote-debugging-address=127.0.0.1',"--remote-debugging-port=$port","--user-data-dir=$managed")
  $id=$null
  $coldOpen=(!$target -and $Action -eq 'Open')
  # Bringing an already verified window forward needs no assets or CLI.
  # Keep the full validation below, including the final render check.
  if($target -and $Action -eq 'Open'){$id=Open-LeafWindow $target $argsApp}
  $worker=$null
  $cli=$null
  try {
    if($Meter -eq 'On'){
      # Verify the CLI and Node independently. Neither is run on this
      # background thread. The script comes only from the packaged function.
      $worker=[PowerShell]::Create()
      [void]$worker.AddScript((Get-Command Get-LeafVeinUsageClient -CommandType Function).Definition).AddArgument($codex)
      $signatureJob=$worker.BeginInvoke()
    }
    $node=Get-LeafNode
    $tone=Initialize-LeafTheme -Root $cache -Templates $templates -ImageFile $ImageFile -UseDefault:($Action -eq 'Default')
    $meta=& $node $injector --check-payload --theme-dir $active
    if($LASTEXITCODE -ne 0 -or !(($meta -join '')|ConvertFrom-Json).pass){throw '主题资源验证失败。'}
    # An explicit, non-interactive test run never consents on behalf of the next user.
    if(!$AcknowledgeLocalDebugging){Write-LeafBytes $pref ([Text.Encoding]::ASCII.GetBytes($Meter))}
    [void][IO.Directory]::CreateDirectory($managed)
    # The verified client can start while the optional quota reader is
    # checked. Only the watcher needs its path, and only after verification.
    if(!$target){$launchId=Start-DreamSkinCodexDirect -Codex $codex -Arguments $argsApp}
    if($worker){
      try {$cli=$worker.EndInvoke($signatureJob) | Select-Object -First 1}
      catch {$cli=$null}
      if($cli){$env:LEAFVEIN_USAGE_CLI=$cli}
      else {Write-Warning '未找到受信任的额度接口，继续使用壁纸。'}
    }
  } finally {if($worker){$worker.Dispose()}}
  if(!$target){
    $deadline=(Get-Date).AddSeconds(42)
    do {
      Start-Sleep -Milliseconds 100
      if(Test-DreamSkinPortAvailable $port){continue}
      $target=Get-ProfileOwner
      if($target -and $target.ProcessId -ne $launchId){throw '新窗口归属已发生变化，未连接。'}
      if($target){$id=Get-DreamSkinVerifiedCdpIdentity -Port $port -Codex $codex -ExpectedPid $launchId}
    } while(!$id -and (Get-Date) -lt $deadline)
  } elseif(!$id) {
    $id=Open-LeafWindow $target $argsApp
  } else {
    $fresh=Get-LeafIdentity $target
    if(!$fresh -or $fresh.BrowserId -cne $id.BrowserId){throw '主题窗口已改变，请重试。'}
  }
  if(!$id){throw '没有可验证的主题窗口。请运行 Restore.cmd 检查并关闭独立窗口。'}
  try {Start-LeafTray $target}
  catch {Write-Warning ("托盘入口未启动。仍可用 Restore.cmd 退出。"+$_.Exception.Message)}
  if($previous -and $previous.browserId -ceq $id.BrowserId -and
     (Get-DreamSkinProcessStartedAt $previous.injectorPid) -ceq $previous.injectorStartedAt){
    if(Test-LeafRender $id){Write-Host 'LeafVein 已生效。';return}
    throw '主题还未就绪。请用 Restore.cmd 退出主题窗口后重试。'
  }
  $launchArgs=@($injector,'--watch','--port',"$port",'--browser-id',$id.BrowserId,'--theme-dir',$active)
  if($coldOpen){$launchArgs+='--cold-opening'}
  foreach($log in 'skin.log','error.log','skin.log.bootstrap-result.json'){
    Assert-DreamSkinNoReparseComponents (Join-Path $cache $log)
  }
  $job=Start-DreamSkinDetachedNodeDaemon -NodePath $node -ArgumentList $launchArgs -StdoutPath (Join-Path $cache 'skin.log') -StderrPath (Join-Path $cache 'error.log')
  $new=[ordered]@{port=$port;browserId=$id.BrowserId;profilePath=$managed;injectorPid=$job.Id;nodePath=$node;
    injectorStartedAt=(Get-DreamSkinProcessStartedAt $job.Id);injectorPath=$injector;meter=[bool]$env:LEAFVEIN_USAGE_CLI}
  if(!$new.injectorStartedAt){throw '主题助手未启动，请运行 Restore.cmd。'}
  Write-LeafBytes $record ([Text.Encoding]::UTF8.GetBytes(($new|ConvertTo-Json -Compress)))
  if(!(Test-LeafRender $id -Starting:$coldOpen) -or $job.HasExited){throw '没有确认显示效果。请运行 Restore.cmd 关闭独立窗口，日常应用保持原样。'}
  Write-Host '已启用 LeafVein。结束使用请运行 Restore.cmd。'
} finally {
  if($held){$lock.ReleaseMutex()}
  $lock.Dispose()
}
