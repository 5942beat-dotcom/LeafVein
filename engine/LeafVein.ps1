# LeafVein for Windows x64. All public entry points share the same explicit mode selection.
[CmdletBinding(SupportsShouldProcess=$true)]
param(
  [ValidateSet('Open','Apply','Default','Settings','Check','Restore','Doctor','Original')]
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
    'Original' {'使用本机原版 ChatGPT 配置启动主题'}
    'Restore' {'暂停工作区主题或退出独立窗口'}
    'Settings' {'设置启动方式和额度显示'}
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
$env:LEAFVEIN_WORKSPACE_LIMITED=''
$env:LEAFVEIN_FIRST_RUN=''
$env:NODE_USE_ENV_PROXY=''
. (Join-Path $PSScriptRoot 'Windows.ps1')
. (Join-Path $PSScriptRoot 'Theme.ps1')
. (Join-Path $PSScriptRoot 'Session.ps1')
. (Join-Path $PSScriptRoot 'Instances.ps1')
. (Join-Path $PSScriptRoot 'Workspace.ps1')
$root=Split-Path -Parent $PSScriptRoot
$templates=Join-Path $root 'themes'
$cache=Join-Path $env:LOCALAPPDATA 'LeafVein'
$managed=Join-Path $cache 'profile'
$active=Join-Path $cache 'active'
$pref=Join-Path $cache 'consent-v1.txt'
$modePath=Join-Path $cache 'launch-mode-v1.txt'
$record=Join-Path $cache 'running.json'
$port=9437
$injector=Join-Path $PSScriptRoot 'scripts\injector.mjs'
if($Action -eq 'Original'){
  if($ImageFile){throw '仅 Apply 可指定图片。'}
  if($ExpectedOwner){throw 'Original 不支持指定独立窗口归属。'}
  if($Meter -ne 'Ask'){throw 'Original 不修改已保存的额度设置。'}
  foreach($nativeFile in @(
    (Join-Path $PSScriptRoot 'Native.ps1'),
    (Join-Path $PSScriptRoot 'scripts\native-pipe.mjs'),
    (Join-Path $PSScriptRoot 'scripts\native-session.mjs'),
    (Join-Path $root 'native-preferences.json')
  )){
    Assert-DreamSkinNoReparseComponents $nativeFile
    if(![IO.File]::Exists($nativeFile)){
      throw '此目录未包含本机原版入口所需组件，无法使用 Original 模式。标准独立版仍可正常使用。'
    }
  }
}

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
  $st=ConvertFrom-LeafStateRecord ([IO.File]::ReadAllText($record))
  if($st.profilePath -ine $managed -or $st.port -ne $port -or !$st.injectorPath -or !$st.injectorStartedAt -or
     !$st.nodePath -or !$st.injectorPid -or !(Test-DreamSkinBrowserId $st.browserId)){
    throw 'LeafVein 会话记录不完整，已停止。'
  }
  return $st
}
function Show-LeafQuestion($text,$buttons){
  . (Join-Path $PSScriptRoot 'Rhine.ps1')
  if($buttons -ne 'YesNo'){throw '无法确认操作，已停止。'}
  Show-LeafNotice -Heading '强制结束独立窗口？' -Text $text -Kind Warning -Confirm '强制结束' -Cancel '保留窗口'
}
function Test-LeafRender($identity,[switch]$Starting,[ref]$Waiting,[bool]$MeterAvailable=$false){
  # A cold app can replace its initial surface while the theme attaches.
  # Verification returns as soon as the expected revision is ready.
  if($Waiting){$Waiting.Value=$false}
  $timeout=if($Starting){42000}else{12000}
  # Check the display that the running watcher actually installed. This flag
  # selects only the read-only verifier's markup. It grants no CLI access.
  $display=if($MeterAvailable){'on'}else{'off'}
  $out=& $node $injector --verify --verify-meter $display --port $port --browser-id $identity.BrowserId --theme-dir $active --timeout-ms $timeout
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

# A saved launch mode must not eat the user's selections if login is
# interrupted. A single scoped ticket carries presentation only. Node validates
# the fields and commits its receipt alongside the selected profile's settings.
function New-LeafSetup($Mode,$Preferences){
  $edition=if([IO.File]::Exists((Join-Path $root 'studio\completion-alert.js'))){'t'}else{'e'}
  $file=Join-Path $cache "setup-pending-v1-$Mode-$edition.txt"
  Assert-DreamSkinNoReparseComponents $file
  $prior=''
  if([IO.File]::Exists($file)){
    if([IO.FileInfo]::new($file).Length -gt 547){throw '待应用的向导设置异常。请检查叶脉数据目录。'}
    $prior=[IO.File]::ReadAllText($file)
    if($prior -and $prior -cnotmatch ("^[a-f0-9]{32}-$edition" + ':\{[^\x00\r\n]{0,510}\}\z')){
      throw '待应用的向导设置异常。请检查叶脉数据目录。'
    }
  }
  $value=if($Preferences){[Guid]::NewGuid().ToString('N')+'-'+$edition+':'+$Preferences}else{$prior}
  [pscustomobject]@{Path=$file;Prior=$prior;Payload=$value;Launched=$false;Pending=$false}
}

function Get-LeafConsentSummary {
  try {
    Assert-DreamSkinNoReparseComponents $pref
    if(![IO.File]::Exists($pref)){return '尚未记录额度授权。'}
    $value=[IO.File]::ReadAllText($pref).Trim()
    if($value -ceq 'On'){return '当前已允许查询额度。'}
    if($value -ceq 'Off'){return '当前未允许查询额度。'}
  } catch {}
  return '无法读取当前额度授权。请重新打开启动设置核对。'
}

function Save-LeafLaunchChoice {
  if($AcknowledgeLocalDebugging -or $ExpectedOwner){return}
  $updates=[ordered]@{}
  if($setup -and $setup.Launched){
    $remaining=if($setup.Pending){$setup.Payload}else{''}
    if($remaining -cne $setup.Prior){$updates[$setup.Path]=[Text.Encoding]::UTF8.GetBytes($remaining)}
  }
  if($priorMode -cne $mode){$updates[$modePath]=[Text.Encoding]::ASCII.GetBytes($mode)}
  # Publish consent last, so a rejected mode never enables a new query.
  if($saved -cne $Meter){$updates[$pref]=[Text.Encoding]::ASCII.GetBytes($Meter)}
  if($updates.Count){
    try {
      $files=foreach($path in $updates.Keys){
        $item=New-LeafWrite $path
        $item.Data=$updates[$path]
        $item
      }
      Publish-LeafWrites @($files)
    }
    catch {throw ('LV-SETTINGS 启动设置未能一起保存。'+(Get-LeafConsentSummary)+' '+$_.Exception.Message)}
  }
  if($makeShortcut){
    try {
      . (Join-Path $PSScriptRoot 'Shortcuts.ps1')
      Add-LeafDesktopShortcut (Get-LeafShortcutContext)
    } catch {
      $reason=$_.Exception.Message
      . (Join-Path $PSScriptRoot 'Rhine.ps1')
      [void](Show-LeafNotice -Heading '叶脉已打开，未新建桌面入口' -Text (
        $reason+[Environment]::NewLine+'可在对话栏右下角的双环 → 启动快捷方式里管理。'))
    }
  }
}

function Start-LeafTray($App){
  try {
    $tray=Join-Path $PSScriptRoot 'LeafVein.Tray.exe'
    Assert-DreamSkinNoReparseComponents $tray
    if(![IO.File]::Exists($tray)){throw 'Tray is not built'}
    $client=Get-Process -Id $App.ProcessId -ErrorAction Stop
    try {
      Assert-LeafSingleInstance $codex $App
      $owner=Get-LeafOwnerKey $client
      $helper=Start-Process -FilePath $tray -ArgumentList $owner -WindowStyle Hidden -PassThru -ErrorAction Stop
      try {
        if($helper.WaitForExit(300) -and $helper.ExitCode -ne 0){throw 'Tray failed'}
      } finally {$helper.Dispose()}
    } finally {$client.Dispose()}
  } catch {
    Write-Warning '独立窗口托盘不可用。请用 Start.cmd 唤回，从 ChatGPT 托盘正常退出，或用 Restore.cmd 检查。'
  }
}

$codex=Get-DreamSkinCodexInstall
if($codex.AppUserModelId -cne 'OpenAI.Codex_2p2nqsd0c76g0!App' -or
    (Get-AuthenticodeSignature -LiteralPath $codex.Executable).Status -ne 'Valid'){throw '无法验证商店应用与签名。'}
$lock=[Threading.Mutex]::new($false,'Local\LeafVein-Lifecycle-v1')
$held=$false
$themeChange=if($Action -in 'Apply','Default'){[pscustomobject]@{Files=$null;Confirmed=$false}}
try {
  try {$held=$lock.WaitOne(0)} catch [Threading.AbandonedMutexException] {$held=$true}
  if(!$held){throw 'LeafVein 正在处理另一个操作，请稍后重试。'}
  if($Action -eq 'Original'){
    . (Join-Path $PSScriptRoot 'Native.ps1')
    Open-LeafOriginal
    return
  }
  if($ImageFile -and $Action -ne 'Apply'){throw '仅 Apply 可指定图片。'}
  if($ExpectedOwner -and $Action -notin 'Open','Restore'){throw '无效的托盘操作。'}
  Assert-DreamSkinNoReparseComponents $modePath
  $priorMode=$null
  if([IO.File]::Exists($modePath)){
    $value=[IO.File]::ReadAllText($modePath).Trim()
    if($value -cin 'Workspace','Isolated'){$priorMode=$value}
  }
  $mode=$priorMode
  $makeShortcut=$false
  $saved=$null
  $choice=$null
  $setup=$null
  if($ExpectedOwner){
    # A tray operation must never fall through to a different launch mode.
    $mode='Isolated'
  }elseif($Action -in 'Open','Apply','Default','Settings'){
    if($Action -eq 'Settings'){Assert-LeafSingleInstance $codex}
    if($Action -eq 'Apply' -and !$ImageFile){$ImageFile=Select-LeafImage;if(!$ImageFile){return}}
    Assert-DreamSkinNoReparseComponents $pref
    if([IO.File]::Exists($pref)){
      $saved=[IO.File]::ReadAllText($pref).Trim()
      if($Meter -eq 'Ask' -and $saved -in 'On','Off'){$Meter=$saved}
    }
    if($AcknowledgeLocalDebugging -and $Action -ne 'Settings' -and $Meter -ne 'Ask'){
      # Historical, noninteractive developer invocations authorize ONLY the
      # isolated profile. They do not change or infer the user's mode.
      $mode='Isolated'
    }elseif(!$mode -or $Action -eq 'Settings' -or $Meter -eq 'Ask' -or $saved -notin 'On','Off'){
      . (Join-Path $PSScriptRoot 'Welcome.ps1')
      $initial=if($mode){$mode}else{'Workspace'}
      $choice=Show-LeafWelcome $Action ($saved -eq 'On') $initial
      if(!$choice){return}
      if($choice.Mode -cnotin 'Workspace','Isolated' -or $choice.Meter -cnotin 'On','Off'){throw '无效的启动选择。'}
      $mode=$choice.Mode
      $Meter=$choice.Meter
      $makeShortcut=$choice.Shortcut
      if($Action -eq 'Settings' -and $choice.OpenAfterSetup){$Action='Open'}
    }
    # A running watcher keeps the quota consent it was started with.
    # Never persist changed or renewed consent while reusing that watcher.
    if($choice -or (!$AcknowledgeLocalDebugging -and $Meter -ine $saved)){
      Assert-LeafSingleInstance $codex
    }
    if($Action -eq 'Settings'){
      [void][IO.Directory]::CreateDirectory($cache)
      Save-LeafLaunchChoice
      Write-Host '设置已保存。下次打开叶脉时生效。'
      return
    }
  }
  if($Action -in 'Open','Apply','Default' -and !$AcknowledgeLocalDebugging -and !$ExpectedOwner){
    $setup=New-LeafSetup $mode $choice.Preferences
  }
  if($mode -eq 'Workspace'){
    if($Action -eq 'Doctor'){
      $node=Get-LeafNode
      $native=Get-LeafPackageWorkspace $node $codex
      if($native){
        try{$own=$native.OwnedProcess() -gt 0}catch{$own=$false}
      }else{
        $paths=Get-LeafWorkspacePaths
        $apps=@(Get-LeafAppRoots $codex)
        $own=$apps.Count -eq 1 -and (Test-LeafWorkspaceOwner $apps[0] (Read-LeafWorkspaceStatus $paths.Status) $node $paths.Script $codex)
      }
      [pscustomobject]@{App=$codex.Version;Node=(& $node --version);Mode=$mode;Port=$null;OwnWindow=$own;QuotaAvailable=[bool](Get-LeafVeinUsageClient $codex);Artwork=(Test-Path -LiteralPath (Join-Path $templates 'background.png'))}
      return
    }
    Invoke-LeafWorkspace $Action $Meter $ImageFile $setup $themeChange
    if($themeChange){$themeChange.Confirmed=$true}
    if($Action -in 'Open','Apply','Default'){Save-LeafLaunchChoice}
    return
  }
  # Check/Restore from installations with no mode record keep the old
  # isolated recovery path. Never start a client as part of diagnostics.
  Assert-DreamSkinNoReparseComponents $managed
  $target=Get-ProfileOwner
  if($ExpectedOwner){
    if(!$target){throw '原来的叶脉窗口已退出，未操作其他窗口。'}
    $client=Get-Process -Id $target.ProcessId -ErrorAction Stop
    try {
      if((Get-LeafOwnerKey $client) -cne $ExpectedOwner){throw '原来的叶脉窗口已退出，未操作其他窗口。'}
    } finally {$client.Dispose()}
    $recorded=Read-LeafState
    if(!$recorded -or $recorded.injectorPath -ine $injector){throw '此窗口不属于当前叶脉目录。'}
    $confirmed=Get-LeafIdentity $target -OwnerOnly
    if(!$confirmed -or $confirmed.BrowserId -cne $recorded.browserId){throw '原来的独立窗口已变化。'}
    if($Action -eq 'Open'){
      Assert-LeafSingleInstance $codex $target
      $null=Open-LeafWindow $target (Get-LeafIsolatedArguments)
      return
    }
  }
  if($Action -eq 'Restore'){
    $previous=Read-LeafState
    if($target -and $previous -and $previous.injectorPath -ine $injector){
      throw '正在运行的独立窗口来自另一份 LeafVein。请从原目录运行 Restore.cmd，或从 ChatGPT 托盘正常退出。'
    }
    if($target -and !(Stop-LeafWindow $target)){
      Write-Host '已取消。独立实例和主题仍在运行。'
      return
    }
    if((Get-ProfileOwner) -or !(Test-DreamSkinPortAvailable $port)){throw '调试连接尚未关闭。'}
    # The watcher exits with the browser identity. Stop a straggler only
    # after verifying the saved executable, arguments, start time and port.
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
  }
  if($Action -eq 'Doctor'){
    $cli=Get-LeafVeinUsageClient $codex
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
    if($state.logStatus -cin 'EPERM','EACCES','EROFS'){
      Write-Warning "系统拒绝写入独立窗口日志，助手已跳过日志输出。诊断码 LV-I-LOG $($state.logStatus)"
    }
    if(!$state -or $state.injectorPath -ine $injector){throw '请使用打开这个独立窗口的叶脉目录检查显示效果。'}
    $waiting=$false
    if($state.browserId -cne $id.BrowserId -or !(Test-LeafRender $id -Waiting ([ref]$waiting) -MeterAvailable:($state.meter -is [bool] -and $state.meter))){
      if($waiting){throw '正在等待登录或初始设置，尚未验证主题。请进入工作区后再运行 Check.cmd。'}
      throw '未能确认主题已生效。'
    }
    Write-Host '已验证 LeafVein 页面、资源和版本。'
    return
  }
  Assert-LeafSingleInstance $codex $target
  [void][IO.Directory]::CreateDirectory($cache)
  $previous=Read-LeafState
  if($target -and $previous -and $previous.injectorPath -ine $injector){
    throw '另一份 LeafVein 正在运行，请先保存工作并从 ChatGPT 原生托盘退出。'
  }
  $argsApp=Get-LeafIsolatedArguments
  $id=$null
  $targetWasRunning=[bool]$target
  $coldOpen=(!$target -and $Action -eq 'Open')
  # Bringing an already verified window forward needs no assets or CLI.
  # Keep the full validation below, including the final render check.
  if($target -and $Action -eq 'Open'){$id=Open-LeafWindow $target $argsApp}
  $usageCheck=$null
  $cli=$null
  try {
    if($Meter -eq 'On'){$usageCheck=Start-LeafUsageCheck $codex}
    $node=Get-LeafNode
    $tone=Initialize-LeafTheme -Root $cache -Templates $templates -ImageFile $ImageFile -UseDefault:($Action -eq 'Default') -Transaction $themeChange
    $meta=& $node $injector --check-payload --theme-dir $active
    if($LASTEXITCODE -ne 0 -or !(($meta -join '')|ConvertFrom-Json).pass){throw '主题资源验证失败。'}
    [void][IO.Directory]::CreateDirectory($managed)
    # The verified client can start while the optional quota reader is
    # checked. Only the watcher needs its path, and only after verification.
    if(!$target){
      Assert-LeafSingleInstance $codex
      $launchId=Start-DreamSkinCodexDirect -Codex $codex -Arguments $argsApp
    }
    if($Meter -eq 'On'){
      $cli=Receive-LeafUsageCheck $usageCheck
      if($cli){$env:LEAFVEIN_USAGE_CLI=$cli}
      else {Write-Warning '未找到受信任的额度接口，继续使用壁纸。'}
    }
  } finally {if($usageCheck){$usageCheck.Worker.Dispose()}}
  if(!$target){
    $deadline=(Get-Date).AddSeconds(42)
    $launched=Get-Process -Id $launchId -ErrorAction SilentlyContinue
    if(!$launched){throw 'ChatGPT 在主题连接前就已退出，未启动主题助手。'}
    try {
      do {
        if($launched.WaitForExit(100)){
          if($launched.ExitCode -ne 0){throw 'ChatGPT 在启动期间异常退出，未启动主题助手。'}
          throw '未建立独立窗口。ChatGPT 已关闭或启动请求被其他实例接收，未启动主题助手。'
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
  Assert-LeafSingleInstance $codex $target
  $reuse=$previous -and $previous.browserId -ceq $id.BrowserId -and
    (Get-DreamSkinProcessStartedAt $previous.injectorPid) -ceq $previous.injectorStartedAt
  if(!$reuse){
    $launchArgs=@($injector,'--watch','--port',"$port",'--browser-id',$id.BrowserId,'--theme-dir',$active)
    if($coldOpen -or (!$targetWasRunning -and $setup.Payload)){$launchArgs+='--cold-opening'}
    $firstRun=if(!$targetWasRunning){$setup.Payload}
    foreach($log in 'skin.log','error.log'){
      Assert-DreamSkinNoReparseComponents (Join-Path $cache $log)
    }
    $job=Start-DreamSkinDetachedNodeDaemon -OptionalLogs -FirstRun $firstRun -NodePath $node -ArgumentList $launchArgs -StdoutPath (Join-Path $cache 'skin.log') -StderrPath (Join-Path $cache 'error.log')
    $new=[ordered]@{port=$port;browserId=$id.BrowserId;profilePath=$managed;injectorPid=$job.Id;nodePath=$node;
      injectorStartedAt=(Get-DreamSkinProcessStartedAt $job.Id);injectorPath=$injector;meter=[bool]$env:LEAFVEIN_USAGE_CLI;
      logStatus=$job.LogStatus}
    if(!$new.injectorStartedAt){throw '主题助手未启动，请运行 Restore.cmd。'}
    Write-LeafBytes $record ([Text.Encoding]::UTF8.GetBytes(($new|ConvertTo-Json -Compress)))
  }
  Start-LeafTray $target
  # Apply the taskbar property while the watcher prepares the first frame.
  try {Set-LeafTaskbarIdentity $target -Starting:$coldOpen}
  catch {Write-Warning ("未能确认任务栏图标。"+$_.Exception.Message)}
  $waiting=$false
  $running=if($reuse){$previous}else{$new}
  $verified=Test-LeafRender $id -Starting:$coldOpen -Waiting ([ref]$waiting) -MeterAvailable:($running.meter -is [bool] -and $running.meter)
  if($waiting -and $Action -eq 'Open'){
    if((Get-DreamSkinProcessStartedAt $running.injectorPid) -cne $running.injectorStartedAt){
      throw '登录前主题助手已退出，请从 ChatGPT 托盘退出后重试。'
    }
    Write-Host '请在 ChatGPT 窗口完成登录或初始设置。进入工作区后，叶脉会自动加载。'
  } elseif(!$verified -or (!$reuse -and $job.HasExited)){
    throw '没有确认显示效果。请检查主题窗口，必要时运行 Restore.cmd。日常应用保持原样。'
  } else {
    Write-Host '已启用独立窗口。可用「叶脉 · 独立窗口」托盘或 Start.cmd 唤回。正常退出请使用 ChatGPT 托盘。'
  }
  if($themeChange){$themeChange.Confirmed=$true}
  if(!$targetWasRunning -and $setup){$setup.Launched=$true;$setup.Pending=$waiting}
  Save-LeafLaunchChoice
} finally {
  try {
    if($themeChange.Files){Complete-LeafGroup $themeChange.Files -Undo:(!$themeChange.Confirmed)}
  } finally {
    if($held){$lock.ReleaseMutex()}
    $lock.Dispose()
  }
}
