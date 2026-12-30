# Windows PowerShell 5.1. Real launcher, routing, checks and persistence.
# Replace external processes, the welcome dialog and renderer with fixtures.
param([string]$Root=(Split-Path -Parent $PSScriptRoot))
$ErrorActionPreference='Stop'
$source=Join-Path $Root 'engine'
$id=[guid]::NewGuid().ToString('N')
$parent=[IO.DirectoryInfo]::new([IO.Path]::GetTempPath()).FullName.TrimEnd('\')
$scratch=Join-Path $parent "LeafVein 叶脉 session $id"
$eng=Join-Path $scratch 'engine'
$entry=Join-Path $eng 'LeafVein.ps1'
$box=Join-Path $scratch 'LeafVein'
$modeFile=Join-Path $box 'launch-mode-v1.txt'
$consentFile=Join-Path $box 'consent-v1.txt'
$stateFile=Join-Path $box 'workspace-v1\status.json'
$nodeCmd=Join-Path $scratch 'node-test.cmd'
$fx=@{Mode='Workspace';Meter='Off';Prompt=0;Opened=0;Theme=0;Port=0;Isolated=0;Pipe=0;Requests='';Busy=$false;Late=$false}
$clientPath='C:\Program Files\WindowsApps\OpenAI.Codex_26.1000.1000.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe'
function New-Client([string]$Line){
  [pscustomobject]@{ProcessId=333;SessionId=37;CreationDate=[datetime]'2026-10-01';ExecutablePath=$clientPath;CommandLine=$Line;ParentProcessId=222}
}
function Expect($condition,$message){if(!$condition){throw "FAILED $message"}; "PASS $message"}
function Denied($op,$why){
  $msg=''
  try{& $op|Out-Null}catch{$msg=$_.Exception.Message}
  if(!$msg -or $msg -notmatch $why){throw "Expected refusal $why, got $msg"}
}
$savedEnv=@{}
foreach($key in 'LOCALAPPDATA','NODE_OPTIONS','NODE_USE_ENV_PROXY','LEAFVEIN_USAGE_CLI','CODEX_ELECTRON_USER_DATA_PATH'){
  $savedEnv[$key]=[Environment]::GetEnvironmentVariable($key)
}
try{
  [void][IO.Directory]::CreateDirectory("$eng\scripts")
  $env:LOCALAPPDATA=$scratch
  $env:CODEX_ELECTRON_USER_DATA_PATH=''

  # The ordinary desktop resolves the Store app before it reaches the native broker.
  & {
    . (Join-Path $source 'Windows.ps1')
    $appRoot=Join-Path $scratch 'registered'
    [void][IO.Directory]::CreateDirectory("$appRoot\app")
    [IO.File]::WriteAllText("$appRoot\app\ChatGPT.exe",'fixture')
    $packageInfo=[pscustomobject]@{Name='OpenAI.Codex';InstallLocation=$appRoot;PackageFullName='fixture'
      PackageFamilyName='OpenAI.Codex_2p2nqsd0c76g0';Version='1.0.0.0';Architecture='X64';SignatureKind='Store';Status='Ok'}
    function Get-AppxPackage {
      if($scenario -eq 'empty'){return}
      if($scenario -eq 'multiple'){return $packageInfo,$packageInfo}
      if($scenario -eq 'other'){
        $unrelated=$packageInfo.PSObject.Copy()
        $unrelated.PackageFamilyName='OpenAI.Codex_other'
        return $unrelated,$packageInfo
      }
      if($scenario -eq 'registration'){throw [UnauthorizedAccessException]::new('private account')}
      if($scenario -eq 'query'){throw [IO.IOException]::new('private account')}
      $packageInfo
    }
    function Get-AppxPackageManifest {
      if($scenario -eq 'denied'){throw [Runtime.InteropServices.COMException]::new('private file',[int]0x80070005)}
      if($scenario -eq 'missing'){throw [IO.FileNotFoundException]::new('private file')}
      [xml]'<Package><Applications><Application Id="App" Executable="app\ChatGPT.exe" EntryPoint="Windows.FullTrustApplication"><VisualElements DisplayName="ChatGPT"/></Application></Applications></Package>'
    }
    foreach($case in @(
        @('empty','当前用户未注册'),
        @('multiple','多个主包'),
        @('registration','注册信息验证失败。读取权限不足'),
        @('query','注册信息验证失败。已停止操作'),
        @('denied','应用文件或清单验证失败。读取权限不足'),
        @('missing','已找到注册信息，但无法确认'))){
      $scenario=$case[0]
      $failure=''
      try{$null=Get-DreamSkinCodexInstall}catch{$failure=$_.Exception.Message}
      Expect ($failure.Contains($case[1]) -and !$failure.Contains('private') -and
        ($failure.Contains('安装或更新') -eq ($scenario -eq 'empty'))) "Store discovery: $scenario"
    }
    $scenario='other'
    Expect ((Get-DreamSkinCodexInstall).AppUserModelId -ceq 'OpenAI.Codex_2p2nqsd0c76g0!App') 'Store: ignore unrelated family before counting main packages'
    $scenario='ok'
    Expect ((Get-DreamSkinCodexInstall).AppUserModelId -ceq 'OpenAI.Codex_2p2nqsd0c76g0!App') 'Store discovery: expected app'
    function Get-AuthenticodeSignature {[pscustomobject]@{Status='Valid'}}
    $packageInfo.Name='OPENAI.CODEX'
    $packageInfo.PackageFamilyName='OPENAI.CODEX_2P2NQSD0C76G0'
    $single=Get-AppxPackageManifest
    $dual=[xml]$single.OuterXml
    $apps=$dual.Package.Applications
    $other=$apps.AppendChild($apps.Application.CloneNode($true))
    $other.Id='Skydive'
    $other.VisualElements.DisplayName='Skydive'
    foreach($xml in $single,$dual){
      $resolved=ConvertTo-DreamSkinCodexInstall $packageInfo $xml
      Expect ($resolved.AppUserModelId -ceq 'OpenAI.Codex_2p2nqsd0c76g0!App') "Store: canonical family with $(@($xml.Package.Applications.Application).Count) entries"
    }
    foreach($field in 'Id','EntryPoint','DisplayName'){
      $bad=[xml]$single.OuterXml
      $app=$bad.Package.Applications.Application
      if($field -eq 'DisplayName'){$app.VisualElements.DisplayName='Skydive'}else{$app.$field='Other'}
      Expect ($null -eq (ConvertTo-DreamSkinCodexInstall $packageInfo $bad)) "Store: reject single app with wrong $field"
    }
    foreach($case in @(@('PackageFamilyName','OpenAI.Codex_other'),@('Name','Other'),@('Status','Modified'),@('Architecture','X86'),@('SignatureKind','None'))){
      $bad=$packageInfo.PSObject.Copy()
      $bad.($case[0])=$case[1]
      $original=$packageInfo
      $packageInfo=$bad
      $message=''
      try{$null=Get-DreamSkinCodexInstall}catch{$message=$_.Exception.Message}
      $packageInfo=$original
      $field=$case[0].Replace('PackageFamilyName','FamilyName')
      Expect ($message.Contains("（$field）") -and !$message.Contains($case[1])) "Store: reject and redact wrong $field"
    }
  }

  # The optional CLI may be absent or unreadable. Exercise the normal broker
  # call without executing the CLI or creating a real workspace.
  & {
    . (Join-Path $source 'Session.ps1')
    . (Join-Path $source 'Workspace.ps1')
    $codex=[pscustomobject]@{AppUserModelId='OpenAI.Codex_2p2nqsd0c76g0!App';Executable=$clientPath}
    $choice=[pscustomobject]@{Preferences='{"voice":"zh","landing":"new"}'}
    $broker=[pscustomobject]@{Calls=0;Usage='';Checks=0;Setup=$null}
    $broker | Add-Member ScriptMethod OwnedProcess {return 0}
    $broker | Add-Member ScriptMethod StartPrepared {param($path,$setup) $this.Calls++;$this.Usage=$path;$this.Setup=$setup;return 'active'}
    function Assert-DreamSkinCodexDirectLaunchTarget {}
    # A process name can be stale. The broker determines ownership, and
    # a real cold start must still verify the CLI if prefetch was skipped.
    function Get-Process {param($Name) if($Name -eq 'ChatGPT'){'hint'}}
    function Get-LeafNode {'fixture'}
    function Get-LeafPackageWorkspace {$broker}
    function Initialize-LeafTheme {}
    function Test-Path {
      if($scenario -eq 'path'){throw [UnauthorizedAccessException]::new('private CLI path')}
      return $scenario -ne 'missing'
    }
    function Get-AuthenticodeSignature {
      $broker.Checks++
      if($scenario -eq 'denied'){throw [UnauthorizedAccessException]::new('private signer')}
      $issuer=if($scenario -eq 'wrong'){'CN=Other, Inc.'}else{'CN=OpenAI, Inc.'}
      [pscustomobject]@{Status=if($scenario -eq 'unsigned'){'NotSigned'}else{'Valid'};SignerCertificate=[pscustomobject]@{Subject=$issuer}}
    }
    foreach($scenario in 'valid','off','missing','unsigned','wrong','denied','path'){
      $meter=if($scenario -eq 'off'){'Off'}else{'On'}
      $before=$broker.Calls
      $probes=$broker.Checks
      Invoke-LeafWorkspace 'Open' $meter '' 3>$null
      Expect ($broker.Setup -ceq $choice.Preferences -and $broker.Calls -eq $before+1 -and ([bool]$broker.Usage -eq ($scenario -eq 'valid')) -and
        ($meter -eq 'On' -or $probes -eq $broker.Checks)) "Quota: $scenario never blocks workspace, only verified CLI passed"
    }
  }

  # Coordinate two workers without asserting a fixed duration. Only this
  # synthetic signer can run in the background. No CLI or client is invoked.
  & {
    . (Join-Path $source 'Session.ps1')
    . (Join-Path $source 'Workspace.ps1')
    $codex=[pscustomobject]@{Begin=[Threading.ManualResetEventSlim]::new();Ready=[Threading.ManualResetEventSlim]::new()
      Fail=$false;Seen=$false;Running=$false;Owned=$false}
    $choice=[pscustomobject]@{Preferences='{"sound":false}'}
    $broker=[pscustomobject]@{Calls=0;Usage=$null;Wakes=0}
    $broker|Add-Member ScriptMethod OwnedProcess {return [int]$codex.Owned}
    $broker|Add-Member ScriptMethod StartPrepared {param($cli,$setup) $this.Calls++;$this.Usage=$cli;return 'active'}
    $broker|Add-Member ScriptMethod Control {param($owner,$action) $this.Wakes++;return 'active'}
    function Get-LeafVeinUsageClient {
      param($Codex)
      $Codex.Seen=$true
      $Codex.Begin.Set()
      if(!$Codex.Ready.Wait(5000)){throw 'theme not ready'}
      if($Codex.Fail){throw 'fixture signer failed'}
      'verified-optional'
    }
    function Assert-DreamSkinCodexDirectLaunchTarget {}
    function Get-Process {param($Name) if($codex.Running){'hint'}}
    function Get-LeafNode {
      if($scenario -in 'parallel','failure' -and !$codex.Begin.Wait(5000)){throw 'verification did not overlap'}
      'fixture'
    }
    function Get-LeafPackageWorkspace {$broker}
    function Initialize-LeafTheme {$codex.Ready.Set()}
    try {
      foreach($scenario in 'parallel','failure','off','wake','pending'){
        $codex.Begin.Reset();$codex.Ready.Reset()
        $codex.Fail=$scenario -eq 'failure'
        $codex.Seen=$false
        $codex.Running=$codex.Owned=$scenario -in 'wake','pending'
        $meter=if($scenario -eq 'off'){'Off'}else{'On'}
        $before=$broker.Calls;$wakes=$broker.Wakes
        $action=if($scenario -eq 'pending'){'Check'}else{'Open'}
        Invoke-LeafWorkspace $action $meter '' 3>$null
        $probe=$scenario -in 'parallel','failure'
        $ok=if($codex.Owned){$broker.Wakes -eq $wakes+1 -and $broker.Calls -eq $before}
            else{$broker.Calls -eq $before+1 -and $broker.Wakes -eq $wakes -and
              $(if($scenario -eq 'parallel'){$broker.Usage -ceq 'verified-optional'}else{!$broker.Usage})}
        Expect ($ok -and $codex.Seen -eq $probe) "Prefetch: $scenario respects consent, readiness and owner"
      }
    }finally{$codex.Begin.Dispose();$codex.Ready.Dispose()}
  }

  # Exercise the real status reader and desktop notice without starting a client or UI.
  & {
    . (Join-Path $source 'Windows.ps1')
    . (Join-Path $source 'Workspace.ps1')
    function Get-LeafAppRoots {throw 'Unexpected process lookup'}
    function Assert-LeafWorkspaceOwner {throw 'Unexpected ownership check'}
    function Start-Sleep {throw 'Unexpected wait'}
    $paths=@{Status=Join-Path $scratch 'status.json'}
    $job=[pscustomobject]@{Id=222;HasExited=$true}
    $wait={Wait-LeafWorkspaceState $paths $id '' $null '' $job $null}
    $early='工作区助手提前退出'
    Denied $wait $early
    & {
      # The bootstrap may observe a PID that has already disappeared.
      function Invoke-DreamSkinDaemonBootstrap {
        [pscustomobject]@{ExitCode=0;Output='{"pid":222,"logs":"OK"}'}
      }
      $clock=@{Time=[datetime]'2026-10-01'}
      function Get-Date {return $clock.Time}
      function Get-Process {return $null}
      function Start-Sleep {$clock.Time=$clock.Time.AddSeconds(6)}
      $gone={Start-DreamSkinDetachedNodeDaemon -NodePath 'fixture' -ArgumentList @('test') -StdoutPath "$scratch\out" -StderrPath "$scratch\private" -EarlyExitMessage (Get-LeafWorkspaceEarlyExitMessage)}
      Denied $gone '^工作区助手提前退出。请检查 ChatGPT 的启动提示，未改用独立窗口。$'
    }
    $status=@{launch=$id;app=333;watcher=222;state='';id=''}
    function Write-TestStatus {[IO.File]::WriteAllText($paths.Status,($status|ConvertTo-Json -Compress))}
    $desktop=Join-Path $scratch 'Desktop.ps1'
    [IO.File]::Copy((Join-Path $source 'Desktop.ps1'),$desktop)
    [IO.File]::WriteAllText("$scratch\LeafVein.ps1",'param($Action); & $wait')
    [IO.File]::WriteAllText("$scratch\Rhine.ps1",'function Show-LeafNotice($Heading,$Text,$Kind){$fx.Notice=$Text}')
    foreach($case in @(
      @{State='failed';Reason='工作区连接失败'}
      @{State='exited';Reason='工作区连接已结束'}
      @{State='active';Reason=$early}
    )){
      $status.state=$case.State
      Write-TestStatus
      $fx.Notice=''
      & $desktop -Action Open
      Expect ($LASTEXITCODE -eq 2 -and $fx.Notice.StartsWith($case.Reason) -and $fx.Notice -match '未改用独立窗口' -and
        $fx.Notice -match '原版 ChatGPT.*正常打开.*保存.*任务结束.*托盘.*退出.*再启动叶脉' -and
        $fx.Notice -notmatch '全部解压') "exited watcher with $($case.State) gives specific recovery advice"
    }
    & {
      $wait={throw '商店版 ChatGPT 应用清单验证失败。读取权限不足，已停止操作。'}
      $fx.Notice=''
      & $desktop -Action Open
      Expect ($LASTEXITCODE -eq 2 -and $fx.Notice -match '读取权限不足' -and
        $fx.Notice -match '请勿修改 WindowsApps 权限' -and
        $fx.Notice -notmatch '安装或更新|搜索 ChatGPT|全部解压') 'Store read refusal keeps the cause without an install prompt'
    }
    foreach($fault in @('端口或窗口归属不符，已停止。','无法识别 ChatGPT 进程的命令行。',
       '主题助手未能启动。诊断码 LV-I-BOOT EPERM','商店版 ChatGPT 安装目录归属（LV-W-STORE-ROOT）验证失败。')){
      & {
        $wait={throw $fault}
        $fx.Notice=''
        & $desktop -Action Open
        Expect ($LASTEXITCODE -eq 2 -and $fx.Notice.StartsWith($fault) -and $fx.Notice -notmatch '全部解压') 'do not suggest extraction for owner, store or bootstrap errors'
      }
    }
    $job | Add-Member NoteProperty ExitCode 0x4c57
    Denied $wait '无法写入状态目录.*LV-W-STORAGE'
    $job.ExitCode=0x4c56
    $fx.Notice=''
    & $desktop -Action Open
    Expect ($LASTEXITCODE -eq 2 -and $fx.Notice -match '权限不足.*未改用独立窗口' -and
      $fx.Notice -match '开始菜单.*WindowsApps.*LV-W-SPAWN' -and $fx.Notice -notmatch '全部解压|错误 5') 'direct launch refusal has safe advice without inferring a native code'
    $status.state='failed'
    Write-TestStatus
    Denied $wait '工作区连接失败'
    foreach($code in 5,1,$null){
      $job.ExitCode=$code
      $status.state='active'
      Write-TestStatus
      Denied $wait $early
    }
    $status.state='pending'
    Write-TestStatus
    Denied $wait $early
    $status.state='unknown'
    Write-TestStatus
    Denied $wait '工作区状态文件异常'
    $status.state='failed'
    foreach($field in 'launch','watcher','id'){
      $value=$status[$field]
      $status[$field]=if($field -eq 'watcher'){444}else{[guid]::NewGuid().ToString('N')}
      Write-TestStatus
      Denied $wait $early
      $status[$field]=$value
    }
  }

  foreach($name in 'Windows.ps1','Instances.ps1','Session.ps1','Workspace.ps1','Theme.ps1',
      'scripts\workspace-pipe.mjs','scripts\workspace-session.mjs','scripts\workspace-control.mjs'){
    [IO.File]::Copy((Join-Path $source $name),(Join-Path $eng $name))
  }
  $body=[IO.File]::ReadAllText((Join-Path $source 'LeafVein.ps1')).Replace(
    'Local\LeafVein-Lifecycle-v1',"Local\LeafVein-Fixture-$id")
  [IO.File]::WriteAllText($entry,$body,[Text.Encoding]::UTF8)
  [IO.File]::WriteAllText($nodeCmd,"@echo off`r`nif /i ""%~1""==""--version"" (echo v24.0.0) else (echo {""pass"":true})`r`nexit /b 0`r`n")
  $welcome=@'
function Show-LeafWelcome($Action,$WasOn,$Initial){
  $fx.Prompt++;$fx.Initial=$Initial
  if($fx.Mode -eq 'Cancel'){return}
  [pscustomobject]@{Mode=$fx.Mode;Meter=$fx.Meter;Shortcut=$false;Preferences=$fx.Preferences;OpenAfterSetup=$fx.OpenAfterSetup}
}
'@
  [IO.File]::WriteAllText("$eng\Welcome.ps1",$welcome,[Text.Encoding]::UTF8)
  $stub=@'
function Get-DreamSkinCodexInstall {[pscustomobject]@{AppUserModelId='OpenAI.Codex_2p2nqsd0c76g0!App';Executable=$clientPath;Version='fixture'}}
function Assert-DreamSkinCodexDirectLaunchTarget($Codex){if($Codex.Executable -cne $clientPath){throw 'target'}}
function Get-AuthenticodeSignature {[pscustomobject]@{Status='Valid';SignerCertificate=[pscustomobject]@{Subject='CN=OpenJS Foundation'}}}
function Get-Command([string]$Name) {if($Name -eq 'node.exe'){return [pscustomobject]@{Source=$nodeCmd}};throw 'Unexpected command'}
function Get-LeafVeinUsageClient {return $null}
function Initialize-LeafTheme {$fx.Theme++; if($fx.Late){$fx.Client=New-Client ('"'+$clientPath+'"')};'light'}
function Get-Process($Id,$ErrorAction,$Name) {
  if($Name -eq 'ChatGPT'){return $fx.Client}
  if($Id -eq $PID){return [pscustomobject]@{SessionId=37}}
  if($Id -ne 333){throw 'unexpected process'}
  $p=[pscustomobject]@{Id=333;HasExited=$false;StartTime=[datetime]'2026-10-01';MainWindowHandle=[intptr]1}
  $p|Add-Member ScriptMethod Dispose {}
  $p
}
function Get-CimInstance($ClassName,$Filter,$Property,$ErrorAction){
  if($Filter -ceq 'ProcessId=222'){return $fx.Parent}
  if($Filter -cne "Name = 'ChatGPT.exe' AND SessionId = 37"){throw 'Unscoped host enumeration'}
  if($fx.Client -and $fx.Client.SessionId -eq 37){$fx.Client}
}
function Get-DreamSkinPortListeners($Port) {
  $fx.Port++
  if($fx.Busy){[pscustomobject]@{LocalAddress='127.0.0.1';OwningProcess=333}}
}
function Test-DreamSkinPortAvailable {return !$fx.Busy}
function Show-LeafVeinTrialWindow($app){if($app.ProcessId -ne 333){throw 'foreign activation'};$fx.Opened++}
function Stop-Process {throw 'No process termination allowed'}
function Stop-LeafWindow {throw 'No close allowed'}
function Start-Process {throw 'No activation allowed'}
function Start-DreamSkinCodexDirect($Codex,$Arguments) {
  if($Arguments -notcontains "--user-data-dir=$managed" -or $Arguments -notcontains '--remote-debugging-port=9437'){throw 'isolated args'}
  $fx.Isolated++;throw 'SIMULATED_ISOLATED_LAUNCH'
}
function Start-DreamSkinDetachedNodeDaemon($NodePath,$ArgumentList,$StdoutPath,$StderrPath,$EarlyExitMessage,$FirstRun) {
  $fx.Forwarded=$FirstRun
  if($EarlyExitMessage -notmatch '工作区助手提前退出'){throw 'missing workspace-only early exit message'}
  if($NodePath -ne $nodeCmd -or $ArgumentList.Count -ne 3 -or $ArgumentList[0] -ne "$eng\scripts\workspace-session.mjs" -or
    $ArgumentList[1] -ne $clientPath -or $ArgumentList[2] -cnotmatch '^[0-9a-f]{32}$'){throw 'bad workspace arguments'}
  $fx.Pipe++
  $fx.Client=New-Client (ConvertTo-DreamSkinArgumentLine @($clientPath,'--remote-debugging-pipe'))
  $fx.Parent=[pscustomobject]@{ProcessId=222;SessionId=37;CreationDate=[datetime]'2026-09-30';ExecutablePath=$NodePath;
    CommandLine=(ConvertTo-DreamSkinArgumentLine (@($NodePath)+$ArgumentList))}
  $status=@{launch=$ArgumentList[2];app=333;watcher=222;state='active';id=''}|ConvertTo-Json -Compress
  [IO.File]::WriteAllText($stateFile,$status)
  $job=[pscustomobject]@{Id=222;HasExited=$false}
  $job|Add-Member ScriptMethod Dispose {}
  return $job
}
# Test the atomic writer, then acknowledge as the dedicated child would.
$writer=$ExecutionContext.SessionState.InvokeCommand.GetCommand('Write-LeafBytes','Function').ScriptBlock
function Write-LeafBytes([string]$Path,[byte[]]$Data){
  & $writer $Path $Data
  if([IO.Path]::GetFileName($Path) -ne 'request.json'){return}
  $req=[IO.File]::ReadAllText($Path)|ConvertFrom-Json
  $s=[IO.File]::ReadAllText($stateFile)|ConvertFrom-Json
  if($req.launch -cne $s.launch -or $req.id -ceq $s.id){throw 'wrong request owner'}
  $fx.Requests+=$req.action+' '
  $s.id=$req.id
  if($req.action -eq 'pause'){$s.state='paused'}
  if($req.action -eq 'resume'){$s.state='active'}
  [IO.File]::WriteAllText($stateFile,($s|ConvertTo-Json -Compress))
}
'@
  [IO.File]::AppendAllText("$eng\Workspace.ps1","`r`n"+$stub,[Text.Encoding]::UTF8)

  # Simulate actual sharing conflicts, including one after the first publish.
  [void][IO.Directory]::CreateDirectory($box)
  foreach($busy in $modeFile,$consentFile){
    foreach($oldConsent in 'Off','On'){
      [IO.File]::WriteAllText($modeFile,'Workspace')
      [IO.File]::WriteAllText($consentFile,$oldConsent)
      $fx.Mode='Isolated'
      $fx.Meter=if($oldConsent -eq 'Off'){'On'}else{'Off'}
      $reader=[IO.File]::Open($busy,'Open','Read','Read')
      try {Denied {& $entry -Action Settings} 'LV-SETTINGS'}
      finally {$reader.Dispose()}
      Expect ([IO.File]::ReadAllText($consentFile) -ceq $oldConsent -and
        [IO.File]::ReadAllText($modeFile) -ceq 'Workspace' -and
        [IO.Directory]::GetFiles($box).Length -eq 2) 'launch and consent survive a blocked save together'
    }
  }
  [IO.File]::Delete($modeFile)
  $reader=[IO.File]::Open($consentFile,'Open','Read','Read')
  try {Denied {& $entry -Action Settings} 'LV-SETTINGS'}
  finally {$reader.Dispose()}
  Expect (![IO.File]::Exists($modeFile)) 'roll back the first mode creation on a blocked consent change'
  [IO.File]::Delete($consentFile)
  [IO.Directory]::Delete($box)
  $fx.Prompt=0;$fx.Meter='Off'
  $fx.Preferences='{"mode":"off","sound":false}'
  $fx.Mode='Cancel'
  & $entry -Action Open
  Expect ($fx.Initial -ceq 'Workspace' -and ![IO.Directory]::Exists($box)) 'cancel creates no files or process'
  [void][IO.Directory]::CreateDirectory($box)
  [IO.File]::WriteAllText($consentFile,'Off')
  $fx.Mode='Workspace'
  $fx.Client=New-Client ('"'+$clientPath+'"')
  Denied {& $entry -Action Open} '已有 ChatGPT'
  Expect ($fx.Prompt -eq 2 -and !$fx.Pipe -and !$fx.Isolated -and ![IO.File]::Exists($modeFile)) 'old consent alone never selects a mode or opens a second client'
  $fx.Client=$null
  $fx.Late=$true
  Denied {& $entry -Action Open} '已有 ChatGPT'
  Expect (!$fx.Pipe -and !$fx.Isolated -and !$fx.Port) 'a late arrival stops the cold workspace launch before spawn'
  $fx.Client=$null
  $fx.Late=$false
  & $entry -Action Open
  Expect ($fx.Forwarded -cmatch '^[a-f0-9]{32}-e:' -and $fx.Forwarded.Substring(35) -ceq $fx.Preferences) 'confirmed preference reaches only the workspace watcher'
  Expect ($fx.Pipe -eq 1 -and !$fx.Isolated -and [IO.File]::ReadAllText($modeFile) -ceq 'Workspace' -and
    ![IO.Directory]::Exists("$box\profile")) 'cold launch uses only a workspace child and persists the confirmed mode'
  $n=$fx.Prompt
  & $entry -Action Open
  & $entry -Action Restore
  Denied {& $entry -Action Check} '已暂停'
  & $entry -Action Apply -ImageFile 'fixture.png'
  & $entry -Action Default
  & $entry -Action Check
  $doctor=& $entry -Action Doctor
  Expect ($fx.Prompt -eq $n -and $fx.Opened -eq 1 -and $fx.Pipe -eq 1 -and !$fx.Port -and
    $fx.Requests -ceq 'resume pause check resume resume check ' -and $doctor.OwnWindow -and $null -eq $doctor.Port) 'Open, Restore, Check, Apply, Default and Doctor stay with one owner and no TCP probe'
  Denied {& $entry -Action Settings} '已有 ChatGPT'
  Denied {& $entry -Action Open -Meter On} '已有 ChatGPT'
  [IO.File]::WriteAllText($consentFile,'invalid')
  Denied {& $entry -Action Open} '已有 ChatGPT'
  Expect ([IO.File]::ReadAllText($consentFile) -ceq 'invalid') 'changed or corrupt consent cannot be saved over a running watcher'
  [IO.File]::WriteAllText($consentFile,'Off')
  $old=$fx.Client.CommandLine
  $fx.Client.CommandLine+=' --user-data-dir=foreign'
  Denied {& $entry -Action Open} '另一个入口'
  $fx.Client.CommandLine=$old
  $fx.Parent.SessionId=38
  Denied {& $entry -Action Check} '另一个入口'
  $fx.Parent.SessionId=37
  $fx.Parent.CreationDate=[datetime]'2026-10-02'
  Denied {& $entry -Action Restore} '另一个入口'
  $fx.Parent.CreationDate=[datetime]'2026-09-30'
  $fx.Parent.CommandLine+=' bad'
  Denied {& $entry -Action Open} '另一个入口'
  $original=[IO.File]::ReadAllText($stateFile)
  [IO.File]::WriteAllText($stateFile,$original.Replace('"app":333','"app":"333"'))
  Denied {& $entry -Action Open} '状态文件异常'
  [IO.File]::WriteAllText($stateFile,$original)
  Expect ($fx.Opened -eq 1 -and $fx.Pipe -eq 1) 'a changed profile, session, creation time, command or status cannot receive control'
  $fx.Client=$null
  $env:CODEX_ELECTRON_USER_DATA_PATH='D:\fixture'
  Denied {& $entry -Action Open} '自定义用户数据目录'
  $env:CODEX_ELECTRON_USER_DATA_PATH=''
  & $entry -Action Restore
  Denied {& $entry -Action Check} '没有正在运行'
  Expect ($fx.Pipe -eq 1 -and !$fx.Port) 'absent client and profile override never fall back'
  $fx.OpenAfterSetup=$true
  $fx.Preferences='{"mode":"trace"}'
  & $entry -Action Settings
  Expect ($fx.Pipe -eq 2 -and $fx.Forwarded -cmatch '^[a-f0-9]{32}-e:' -and $fx.Forwarded.Substring(35) -ceq $fx.Preferences) 'explicit confirm and open from Settings runs with new preferences'
  $fx.Client=$null
  $fx.OpenAfterSetup=$false
  $fx.Mode='Isolated'
  & $entry -Action Settings
  Expect ($fx.Pipe -eq 2 -and [IO.File]::ReadAllText($modeFile) -ceq 'Isolated' -and !$fx.Isolated) 'settings persist without launching'
  $fx.Client=New-Client ('"'+$clientPath+'"')
  Denied {& $entry -Action Open} '已有 ChatGPT'
  Denied {& $entry -Action Open -Meter Off -AcknowledgeLocalDebugging} '已有 ChatGPT'
  $fx.Client=$null
  $fx.Late=$true
  Denied {& $entry -Action Open} '已有 ChatGPT'
  Expect (!$fx.Isolated) 'isolated and legacy paths refuse a concurrent or late client'
  $fx.Late=$false
  $fx.Client=$null
  Denied {& $entry -Action Open} 'SIMULATED_ISOLATED_LAUNCH'
  Expect ($fx.Isolated -eq 1) 'the explicit isolated choice still uses the original profile and port'
  $argsLine='"'+$clientPath+'" --remote-debugging-address=127.0.0.1 --remote-debugging-port=9437 "--user-data-dir='+$box+'\profile"'
  $fx.Client=New-Client $argsLine
  $fx.Busy=$true
  Denied {& $entry -Action Restore -ExpectedOwner '333-1'} '原来的叶脉窗口已退出'
  $fx.Client.SessionId=38
  Denied {& $entry -Action Restore} '端口或窗口归属不符'
  Denied {& $entry -Action Check} '端口或窗口归属不符'
  $fx.Client.SessionId=37
  $fx.Client.CommandLine=$argsLine+' --user-data-dir=foreign'
  Denied {& $entry -Action Restore} '端口或窗口归属不符'
  Expect ($fx.Opened -eq 1 -and $fx.Pipe -eq 2 -and $fx.Isolated -eq 1) 'stale tray, cross-session listeners and duplicate profile arguments cannot become recovery targets'

  # A complete exit while waiting for onboarding must not consume the setup.
  $fx.Client=$null;$fx.Busy=$false;$fx.Mode='Workspace';$fx.Meter='Off'
  $fx.Preferences='{"appearance":"dark","mode":"off"}'
  $fx.OpenAfterSetup=$true
  [IO.File]::AppendAllText("$eng\Workspace.ps1",[Environment]::NewLine+@'
function Invoke-LeafWorkspace($Action,$Meter,$ImageFile,$Setup,$ThemeChange){
  $fx.Last=$Setup.Payload
  $Setup.Launched=$true
  $Setup.Pending=$fx.Waiting
}
'@,[Text.Encoding]::UTF8)
  $fx.Waiting=$true
  & $entry -Action Settings
  $ticket=$fx.Last
  $pending=Join-Path $box 'setup-pending-v1-Workspace-e.txt'
  Expect ($ticket -cmatch '^[a-f0-9]{32}-e:' -and $ticket.Substring(35) -ceq $fx.Preferences -and
    [IO.File]::ReadAllText($pending) -ceq $ticket) 'interrupted login preserves the confirmed fields and receipt id'
  $fx.Waiting=$false
  $count=$fx.Prompt
  [void][IO.Directory]::CreateDirectory("$scratch\studio")
  [IO.File]::WriteAllText("$scratch\studio\completion-alert.js",'fixture')
  & $entry -Action Open
  Expect (!$fx.Last -and [IO.File]::ReadAllText($pending) -ceq $ticket) 'another edition cannot consume a pending selection'
  [IO.File]::Delete("$scratch\studio\completion-alert.js")
  & $entry -Action Open
  Expect ($fx.Prompt -eq $count -and $ticket -ceq $fx.Last -and ![IO.File]::ReadAllText($pending)) 'retry same selection without another consent prompt'
  & $entry -Action Open
  Expect (!$fx.Last) 'a subsequent launch does not replay a completed selection'
} finally {
  foreach($key in $savedEnv.Keys){[Environment]::SetEnvironmentVariable($key,$savedEnv[$key])}
  if([IO.Directory]::Exists($scratch)){
    $resolved=(Resolve-Path -LiteralPath $scratch).ProviderPath
    if([IO.Path]::GetDirectoryName($resolved) -ine $parent -or [IO.Path]::GetFileName($resolved) -cne "LeafVein 叶脉 session $id"){throw 'Unexpected test path'}
    Remove-Item -LiteralPath $resolved -Recurse -Force
  }
}
