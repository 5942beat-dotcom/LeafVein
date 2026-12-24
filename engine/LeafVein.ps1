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
function Test-LeafRender($identity,[switch]$Starting,[ref]$Waiting){
  # A cold app can replace its initial surface while the theme attaches.
  # Verification returns as soon as the expected revision is ready.
  if($Waiting){$Waiting.Value=$false}
  $timeout=if($Starting){42000}else{12000}
  $out=& $node $injector --verify --port $port --browser-id $identity.BrowserId --theme-dir $active --timeout-ms $timeout
  $resultCode=$LASTEXITCODE
  if(!$out){return $false}
  $report=($out -join [Environment]::NewLine)|ConvertFrom-Json
  if($resultCode -eq 2 -and $report.mode -ceq 'verify' -and $report.port -eq $port -and
     $report.pending -ceq 'onboarding' -and @($report.targets).Count -eq 0){
    if($Waiting){$Waiting.Value=$true}
    return $false
  }
  foreach($item in @($report.targets)){
    $r=$item.result
    if($r.pass -and $r.installed -and $r.revision -and $r.revision -ceq $r.expectedRevision -and
     $r.themeId -ceq 'leafvein' -and $r.stylePresent -and $r.mediaType -ceq 'image' -and
     $r.readiness.windowPass -and $r.readiness.structurePass -and $r.readiness.viewportPass -and
     ($r.readiness.documentPass -or $r.readiness.visibilityDeferred)){return $true}
  }
  return $false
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
    if($target -and !(Stop-LeafWindow $target)){
      Write-Host '已取消。独立实例和主题仍在运行。'
      return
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
    foreach($item in Get-LeafTempRoots){
      if($item.State -eq 'Unavailable'){
        Write-Warning "$($item.Name) 指向的临时目录不存在或无法访问。依赖该目录的工具可能无法启动。"
      }elseif($item.State -eq 'Present'){
        Write-Host "$($item.Name) 临时根目录存在，所在盘可用 $($item.FreeGiB) GiB。未检查各工具的会话子目录。"
      }else{
        Write-Host "$($item.Name) 未能在本机固定磁盘上核实，已跳过。"
      }
    }
    $id=Get-LeafIdentity $target
    if(!$id){throw '没有检测到 LeafVein 的独立窗口。'}
    $state=Read-LeafState
    if($state.meter){$env:LEAFVEIN_USAGE_CLI=$cli}
    $waiting=$false
    if($state.browserId -cne $id.BrowserId -or !(Test-LeafRender $id -Waiting ([ref]$waiting))){
      if($waiting){throw '正在等待登录或初始设置，尚未验证主题。请进入工作区后再运行 Check.cmd。'}
      throw '未能确认主题已生效。'
    }
    Write-Host '已验证 LeafVein 页面、资源和版本。'
    return
  }
  if($Action -eq 'Apply' -and !$ImageFile){$ImageFile=Select-LeafImage;if(!$ImageFile){return}}
  if($ImageFile -and $Action -ne 'Apply'){throw '仅 Apply 可指定图片。'}
  if($Action -eq 'Settings' -and $target){throw '请先从 ChatGPT 原生托盘退出独立实例，再设置额度开关。'}
  Assert-DreamSkinNoReparseComponents $pref
  if($Meter -eq 'Ask' -and $Action -ne 'Settings' -and [IO.File]::Exists($pref)){
    $value=[IO.File]::ReadAllText($pref).Trim()
    if($value -in 'On','Off'){$Meter=$value}
  }
  if($Meter -eq 'Ask' -or (!$AcknowledgeLocalDebugging -and ![IO.File]::Exists($pref))){
    $question='这会打开独立的 ChatGPT 主题窗口。窗口开启时，本机其他程序可能通过 127.0.0.1:9437 读取或控制页面。用完请从 ChatGPT 原生托盘退出。'
    $question+=[Environment]::NewLine+[Environment]::NewLine+'允许叶脉用本机已登录的 Codex CLI 查询剩余额度吗？选“是”允许查询，选“否”不查询，选“取消”退出。以后可用 Settings.cmd 更改。输出测速需在叶脉设置里单独开启。'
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
    throw '另一份 LeafVein 正在运行，请先保存工作并从 ChatGPT 原生托盘退出。'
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
    $launched=Get-Process -Id $launchId -ErrorAction SilentlyContinue
    if(!$launched){throw 'ChatGPT 在主题连接前就已退出，未启动主题助手。'}
    try {
      do {
        if($launched.WaitForExit(100)){
          if($launched.ExitCode -ne 0){throw 'ChatGPT 在启动期间异常退出，未启动主题助手。'}
          Write-Host 'ChatGPT 已关闭，未启动主题助手。'
          return
        }
        if(Test-DreamSkinPortAvailable $port){continue}
        $target=Get-ProfileOwner
        if($target -and $target.ProcessId -ne $launchId){throw '新窗口归属已发生变化，未连接。'}
        if($target){$id=Get-DreamSkinVerifiedCdpIdentity -Port $port -Codex $codex -ExpectedPid $launchId}
      } while(!$id -and (Get-Date) -lt $deadline)
    } finally {$launched.Dispose()}
  } elseif(!$id) {
    $id=Open-LeafWindow $target $argsApp
  } else {
    $fresh=Get-LeafIdentity $target
    if(!$fresh -or $fresh.BrowserId -cne $id.BrowserId){throw '主题窗口已改变，请重试。'}
  }
  if(!$id){throw '没有可验证的主题窗口。请运行 Restore.cmd 检查并关闭独立窗口。'}
  $reuse=$previous -and $previous.browserId -ceq $id.BrowserId -and
    (Get-DreamSkinProcessStartedAt $previous.injectorPid) -ceq $previous.injectorStartedAt
  if(!$reuse){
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
  }
  # Apply the taskbar property while the watcher prepares the first frame.
  try {Set-LeafTaskbarIdentity $target -Starting:$coldOpen}
  catch {Write-Warning ("未能确认任务栏图标。"+$_.Exception.Message)}
  $waiting=$false
  $verified=Test-LeafRender $id -Starting:$coldOpen -Waiting ([ref]$waiting)
  if($waiting -and $Action -eq 'Open'){
    $running=if($reuse){$previous}else{$new}
    if((Get-DreamSkinProcessStartedAt $running.injectorPid) -ceq $running.injectorStartedAt){
      Write-Host '请在 ChatGPT 窗口完成登录或初始设置。进入工作区后，叶脉会自动加载。'
      return
    }
  }
  if(!$verified -or (!$reuse -and $job.HasExited)){
    throw '没有确认显示效果。请检查主题窗口，必要时运行 Restore.cmd。日常应用保持原样。'
  }
  Write-Host '已启用 LeafVein。退出请使用 ChatGPT 原生托盘，无法退出时可运行 Restore.cmd。'
} finally {
  if($held){$lock.ReleaseMutex()}
  $lock.Dispose()
}
