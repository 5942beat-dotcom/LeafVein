# Native workspace launcher, Windows PowerShell 5.1 x64. Do not run Main or Open.
# Add -CheckStore on a machine with the Store edition to check registration
# and the current user's AppExecLink. ChatGPT is never started by this test.
param([Parameter(Mandatory)][string]$Exe,[switch]$CheckStore)
$ErrorActionPreference='Stop'
$asm=[Reflection.Assembly]::LoadFile((Get-Item -LiteralPath $Exe).FullName)
$flags=[Reflection.BindingFlags]'Static, NonPublic'
$private=[Reflection.BindingFlags]'Instance, NonPublic'
$entry=$asm.GetType('LeafVein.WorkspaceEntry',$true)
$aliasType=$asm.GetType('LeafVein.WorkspaceAlias',$true)
$processType=$asm.GetType('LeafVein.WorkspaceProcesses',$true)
$store=$asm.GetType('LeafVein.WorkspaceStore',$true)
function Assert-WorkspaceTest($Success,[string]$Message){
  if(!$Success){throw "FAIL $Message"}
  "PASS $Message"
}
Assert-WorkspaceTest ($asm.EntryPoint.DeclaringType.FullName -ceq 'LeafVein.Launcher' -and $entry.IsPublic) 'compiled desktop and native workspace entry'
$welcome=$entry.GetMethod('Welcome',$flags).Invoke($null,$null)
try{
  $primary=$welcome.FindName('Primary')
  $cancel=$welcome.FindName('Secondary')
  Assert-WorkspaceTest ($primary.Visibility -eq 'Visible' -and !$primary.IsCancel -and $primary.Content -ceq '确定并打开') 'explicit confirmation'
  Assert-WorkspaceTest ($cancel.Visibility -eq 'Visible' -and $cancel.IsCancel) 'cancel without launching'
}finally{$welcome.Close()}
$retry=$entry.GetMethod('Retryable',$flags)
$reason='LV-W-SPAWN EPERM uv=-4048'
foreach($case in @(
  @($false,0x4c56,$reason,$false,$false,$true,'direct access denied'),
  @($false,0x4c56,'LV-W-SPAWN EACCES',$false,$false,$true,'second permission spelling'),
  @($true,0x4c56,$reason,$false,$false,$false,'alias cannot retry'),
  @($false,0x4c56,$reason,$true,$false,$false,'already started'),
  @($false,0x4c56,$reason,$false,$true,$false,'current status exists'),
  @($false,1,$reason,$false,$false,$false,'unconfirmed refusal'),
  @($false,0x4c57,'LV-W-STORAGE EPERM',$false,$false,$false,'storage failure never tries the alias'),
  @($false,0x4c56,'LV-W-TIMEOUT',$false,$false,$false,'timeout'),
  @($false,0x4c56,'LV-W-SPAWN ENOENT uv=-4058',$false,$false,$false,'missing file'),
  @($false,0x4c56,($reason+[char]10+'untrusted'),$false,$false,$false,'extra text')
)){
  $actual=$retry.Invoke($null,[object[]]$case[0..4])
  Assert-WorkspaceTest ($actual -eq $case[5]) ("retry gate: "+$case[6])
}
$family='OpenAI.Codex_2p2nqsd0c76g0'
$client='C:\Program Files\WindowsApps\OpenAI.Codex_26.1000.1000.0_x64__2p2nqsd0c76g0\app\ChatGPT.exe'
function New-TestAliasData([string]$Family,[string]$App,[string]$Image,[string]$Last){
  $text=[Text.Encoding]::Unicode.GetBytes((@($Family,$App,$Image,$Last,'') -join [char]0))
  $bytes=[byte[]]::new($text.Length+12)
  [byte[]](0x1b,0,0,0x80) | ForEach-Object -Begin {$i=0} -Process {$bytes[$i++]=$_}
  [BitConverter]::GetBytes([uint16]($text.Length+4)).CopyTo($bytes,4)
  $bytes[8]=3
  $text.CopyTo($bytes,12)
  return ,$bytes
}
$usage=$entry.GetMethod('VerifyUsageAsync',$flags)
$fixtureClient=[IO.Path]::Combine([IO.Path]::GetTempPath(),[guid]::NewGuid().ToString('N'),'app\ChatGPT.exe')
$missingCli=[IO.Path]::Combine([IO.Path]::GetDirectoryName($fixtureClient),'resources\codex.exe')
$denial=[Threading.CancellationTokenSource]::new()
$onDenied=[Delegate]::CreateDelegate([Action],$denial,'Cancel')
Assert-WorkspaceTest ($null -eq $usage.Invoke($null,[object[]]@($fixtureClient,$missingCli,$false,$onDenied)).GetAwaiter().GetResult() -and !$denial.IsCancellationRequested) 'missing CLI on recheck is not passed to workspace'
Assert-WorkspaceTest ($null -eq $usage.Invoke($null,[object[]]@($fixtureClient,$null,$true,$onDenied)).GetAwaiter().GetResult()) 'limited mode needs no CLI'
foreach($case in @(@($missingCli,$true),@(($missingCli+'.other'),$false))){
  $refused=$false
  try{$null=$usage.Invoke($null,[object[]]@($fixtureClient,$case[0],$case[1],$onDenied))}catch{$refused=$_.Exception.GetBaseException() -is [IO.IOException]}
  Assert-WorkspaceTest $refused 'limited mode and unrelated CLI paths are refused'
}
$denial.Dispose()
$match=$aliasType.GetMethod('Matches',$flags)
function Test-AliasData([byte[]]$Bytes,[int]$Count){
  $match.Invoke($null,[object[]]@($Bytes,$Count,$client))
}
foreach($record in @(
  @($family,"$family!App",$client,'0',$true,'correct binding'),
  @($family.ToUpperInvariant(),($family.ToLowerInvariant()+'!App'),$client,'0',$true,'package casing only'),
  @($family,"$family!app",$client,'0',$false,'case-sensitive app id'),
  @($family,'Other!App',$client,'0',$false,'different AUMID family'),
  @('Other',"$family!App",$client,'0',$false,'different package'),
  @($family,"$family!Skydive",$client,'0',$false,'companion app'),
  @($family,"$family!App",'C:\test\ChatGPT.exe','0',$false,'different image'),
  @($family,"$family!App",$client,'1',$false,'unknown flags'),
  @($family,"$family!App",$client,('0'+[char]0+'extra'),$false,'extra data')
)){
  $data=New-TestAliasData $record[0] $record[1] $record[2] $record[3]
  Assert-WorkspaceTest ((Test-AliasData $data $data.Length) -eq $record[4]) ('alias: '+$record[5])
}
$data=New-TestAliasData $family "$family!App" $client '0'
Assert-WorkspaceTest (!(Test-AliasData $data ($data.Length-2))) 'reject truncation'
foreach($pos in 0,4,8){
  $changed=$data.Clone()
  $changed[$pos]=$changed[$pos] -bxor 1
  Assert-WorkspaceTest (!(Test-AliasData $changed $changed.Length)) "reject wrong header field $pos"
}
# A same-user process cannot authorize itself by connecting to an existing
# receipt. Exercise the actual pipe and PID check in both shipped binaries.
$receiptType=$entry.GetNestedType('Receipt',[Reflection.BindingFlags]::NonPublic)
foreach($case in 'valid','wrong-pid','invalid-byte','bad-name','exit','failed','forged-exit','invalid-exit'){
  $launch=[guid]::NewGuid().ToString('N')
  $closing=$case -cin 'exit','failed','forged-exit','invalid-exit'
  $request=if($closing){''}elseif($case -ceq 'bad-name'){'..\wrong'}else{[guid]::NewGuid().ToString('N')}
  $expected=if($case -cin 'wrong-pid','forged-exit'){$PID+1}else{$PID}
  $channel=[Activator]::CreateInstance($receiptType,$true)
  $clientPipe=$null
  $state=$null
  $denied=$false
  try {
    $receiptType.GetMethod('Start',$private).Invoke($channel,[object[]]@($launch,$request,$expected))
    if($case -ceq 'bad-name'){throw 'unrestricted relay name'}
    $endpoint=if($closing){'start'}else{$request}
    $clientPipe=[IO.Pipes.NamedPipeClientStream]::new('.',"LeafVein.W1.$launch.$endpoint",[IO.Pipes.PipeDirection]::InOut)
    $clientPipe.Connect(2000)
    if($closing){
      $clientPipe.WriteByte(80)
      if($case -ceq 'invalid-exit'){$clientPipe.WriteByte(255)}
      $clientPipe.WriteByte($(if($case -ceq 'failed'){70}else{69}))
      $state=$receiptType.GetMethod('ReadExit',$private).Invoke($channel,$null)
    }else{
      $clientPipe.WriteByte($(if($case -eq 'invalid-byte'){255}else{65}))
      $timer=[Diagnostics.Stopwatch]::StartNew()
      do {
        $state=$receiptType.GetMethod('Poll',$private).Invoke($channel,$null)
        if($state){break}
        Start-Sleep -Milliseconds 20
      }while($timer.ElapsedMilliseconds -lt 3000)
    }
  } catch {
    if($_.Exception.GetBaseException() -isnot [IO.IOException]){throw}
    $denied=$true
  } finally {
    if($clientPipe){$clientPipe.Dispose()}
    $channel.Dispose()
  }
  $accepted=if($case -ceq 'valid'){$state -ceq 'active'}
    elseif($case -ceq 'exit'){$state -is [bool] -and $state}
    elseif($case -ceq 'failed'){$state -is [bool] -and !$state -and !$denied}
    else{$denied -and $null -eq $state}
  Assert-WorkspaceTest $accepted "private receipt: $case"
}
$parse=$entry.GetMethod('Reason',$flags)
foreach($msg in 'LV-W-STORAGE EPERM','LV-W-STORAGE EACCES','LV-W-STORAGE EEXIST','LV-W-STORAGE C:\private'){
  $stream=[Threading.Tasks.TaskCompletionSource[string]]::new()
  $stream.SetResult($msg)
  $parsed=$parse.Invoke($null,[object[]]@($stream.Task))
  $expectedCode=if($msg -match 'private'){'LV-W-INIT'}else{$msg}
  Assert-WorkspaceTest ($parsed -ceq $expectedCode) 'storage diagnostics keep only known codes'
}
$command=$processType.GetMethod('Matches',$flags)
$expected=[string[]]@($client,'--remote-debugging-pipe')
$line='"'+$client+'" --remote-debugging-pipe'
Assert-WorkspaceTest ($command.Invoke($null,[object[]]@($line,1,$expected))) 'exact child command'
Assert-WorkspaceTest ($command.Invoke($null,[object[]]@(($line+" `t "),1,$expected))) 'allow trailing horizontal separators'
foreach($bad in @(($line+' --type=renderer'),('x'+$line),($line+' --user-data-dir=elsewhere'),
    ($line+"`r`n"),($line+[char]0),(' '+$line),($line+" `t --extra"))){
  if($command.Invoke($null,[object[]]@($bad,1,$expected))){throw 'accepted wrong command'}
}
'PASS reject additional or altered arguments'
$role=$processType.GetMethod('IsChild',$flags)
Assert-WorkspaceTest ($role.Invoke($null,[object[]]@(($line+' --type=renderer')))) 'ignore renderer process'
Assert-WorkspaceTest (!$role.Invoke($null,[object[]]@(($line+' -- --type=renderer')))) 'a positional argument cannot disguise a main process'
$mine=[Diagnostics.Process]::GetCurrentProcess()
try{
  $live=$processType.GetMethod('LiveImage',$flags)
  $birth=$mine.StartTime.ToUniversalTime()
  $image=$live.Invoke($null,[object[]]@([int]$mine.Id,$birth))
  Assert-WorkspaceTest ($image -ieq $mine.MainModule.FileName) 'resolve exact process image with limited access'
  $rejected=$false
  try{$null=$live.Invoke($null,[object[]]@([int]$mine.Id,$birth.AddMilliseconds(-1)))}catch{$rejected=$true}
  Assert-WorkspaceTest $rejected 'reject PID with another creation timestamp'
}finally{$mine.Dispose()}
# Exercise the compiled selection, manifest and trust decisions with closed fixtures.
# No package manager, installed files, native trust provider or client is needed here.
function Assert-StoreFailure($Method,[object[]]$Arguments,[string]$Expected,[string]$Label){
  $failure=$null
  try{$null=$Method.Invoke($null,$Arguments)}catch{$failure=$_.Exception.GetBaseException()}
  Assert-WorkspaceTest ($failure -is [InvalidOperationException] -and $failure.Message -ceq $Expected) ('store: '+$Label)
}
$mainPackage=$store.GetMethod('MainPackage',$flags).MakeGenericMethod([type[]]@([string]))
$onePackage=[Func[Collections.Generic.IEnumerable[string]]]{return ,([string[]]@('only'))}
Assert-WorkspaceTest ($mainPackage.Invoke($null,[object[]]@($onePackage)) -ceq 'only') 'store: exactly one main package'
$registrationDenied='商店版 ChatGPT 注册信息验证失败。读取权限不足，已停止操作。'
$registrationFailed='商店版 ChatGPT 注册信息验证失败。已停止操作。'
foreach($case in @(
  @({return ,([string[]]@())},'未找到为当前用户注册的商店版 ChatGPT 主包。请通过 Microsoft Store 安装或更新 x64 版 ChatGPT 后重试。','successful empty enumeration'),
  @({return ,([string[]]@('first','second'))},'商店版 ChatGPT 验证失败。当前用户有多个主包，无法确定唯一入口，已停止操作。','competing main packages'),
  @({throw [UnauthorizedAccessException]::new('private registration')},$registrationDenied,'registration access denied'),
  @({throw [Runtime.InteropServices.COMException]::new('private registration',[int]0x80070005)},$registrationDenied,'registration E_ACCESSDENIED'),
  @({throw [IO.IOException]::new('private wrapper',[ComponentModel.Win32Exception]::new(5,'private registration'))},$registrationDenied,'wrapped native access denied'),
  @({throw [InvalidOperationException]::new('未找到 权限不足 private registration')},$registrationFailed,'enumeration failure cannot imply absence or denial'),
  @({return $null},$registrationFailed,'missing enumeration result')
)){
  $find=[Func[Collections.Generic.IEnumerable[string]]]$case[0]
  Assert-StoreFailure $mainPackage @($find) $case[1] $case[2]
}
$readManifest=$store.GetMethod('ReadManifest',$flags)
$manifestText=@'
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10" xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10">
  <Identity Name="OpenAI.Codex" Publisher="CN=Fixture" ProcessorArchitecture="x64" Version="1.2.3.4" />
  <Applications>
    <Application Id="App" Executable="app/ChatGPT.exe" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="ChatGPT" />
    </Application>
  </Applications>
</Package>
'@
$openManifest=[Func[IO.Stream]]{[IO.MemoryStream]::new([Text.Encoding]::UTF8.GetBytes($manifestText))}
$manifestArgs=[object[]]@($openManifest,'OpenAI.Codex','CN=Fixture',[version]'1.2.3.4')
$fixtureApp=$readManifest.Invoke($null,$manifestArgs)
Assert-WorkspaceTest ($fixtureApp.Name.LocalName -ceq 'Application') 'store: matching in-memory manifest'
$manifestFailed='商店版 ChatGPT 应用清单验证失败。已停止操作。'
$manifestDenied='商店版 ChatGPT 应用清单验证失败。读取权限不足，已停止操作。'
$manifestArgs[1]='OPENAI.CODEX'
$null=$readManifest.Invoke($null,$manifestArgs)
'PASS store: manifest accepts package casing only'
$manifestArgs[1]='Other'
Assert-StoreFailure $readManifest $manifestArgs $manifestFailed 'different manifest package name'
$manifestArgs[1]='OpenAI.Codex'
$manifestArgs[2]='CN=Other'
Assert-StoreFailure $readManifest $manifestArgs $manifestFailed 'manifest publisher mismatch'
$manifestArgs[2]='CN=Fixture'
$manifestText=$manifestText.Replace('Id="App"','Id="Other"')
Assert-StoreFailure $readManifest $manifestArgs $manifestFailed 'missing manifest app cannot imply missing package'
$manifestArgs[0]=[Func[IO.Stream]]{throw [IO.FileNotFoundException]::new('private manifest path')}
Assert-StoreFailure $readManifest $manifestArgs $manifestFailed 'missing manifest file'
$manifestArgs[0]=[Func[IO.Stream]]{throw [UnauthorizedAccessException]::new('private manifest path')}
Assert-StoreFailure $readManifest $manifestArgs $manifestDenied 'manifest access denied'
$manifestArgs[0]=[Func[IO.Stream]]{throw [Security.SecurityException]::new('private manifest path')}
Assert-StoreFailure $readManifest $manifestArgs $manifestDenied 'manifest security refusal'
$trust=$store.GetMethod('RequireTrustedSignature',$flags)
$null=$trust.Invoke($null,[object[]]@(0))
'PASS store: successful trust status'
$signatureFailed='文件的嵌入式 Authenticode 签名验证失败。已停止操作。'
$signatureDenied='文件的嵌入式 Authenticode 签名验证失败。读取权限不足，已停止操作。'
Assert-StoreFailure $trust @([int]0x800B0100) $signatureFailed 'missing embedded signature'
Assert-StoreFailure $trust @(1) $signatureFailed 'nonzero trust status'
Assert-StoreFailure $trust @(5) $signatureDenied 'native signature access denied'
Assert-StoreFailure $trust @([int]0x80070005) $signatureDenied 'signature E_ACCESSDENIED'
Assert-StoreFailure ($store.GetMethod('VerifySignature',$flags)) @('') $signatureFailed 'reject invalid path before native verification'
if($CheckStore){
  $app=$store.GetMethod('Resolve',$flags).Invoke($null,$null)
  $installed=Split-Path -Parent (Split-Path -Parent $app)
  $pkgName=Split-Path $installed -Leaf
  $null=$store.GetMethod('VerifyStoreRoot',$flags).Invoke($null,[object[]]@($installed.PSObject.BaseObject,$pkgName.PSObject.BaseObject,$null))
  'PASS store: actual Windows package volume and resolved paths'
  if(!$asm.GetManifestResourceInfo('LeafVein.zip')){
    $package=Split-Path -Parent $asm.Location
    $cache=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'LeafVein'
    $node=Join-Path $package 'runtime\node.exe'
    . (Join-Path $package 'engine\Windows.ps1')
    . (Join-Path $package 'engine\Workspace.ps1')
    $client=[pscustomobject]@{Executable=$app}
    $bridge=Get-LeafPackageWorkspace $node $client
    Assert-WorkspaceTest ($bridge.GetType() -eq $entry) 'packaged Windows PowerShell loads its own compiled workspace broker'
    $bad=$false
    try{$null=Get-LeafPackageWorkspace ($node+'.wrong') $client}catch{$bad=$true}
    Assert-WorkspaceTest $bad 'refuse an unrelated runtime before starting the desktop'
  }
  Assert-WorkspaceTest ($store.GetMethod('DeclaresAlias',$flags).Invoke($null,[object[]]@($app))) 'signed registered client and current App manifest'
  $lease=$aliasType.GetConstructors($private)[0].Invoke([object[]]@($app))
  try{
    $target=$aliasType.GetField('FileName',$private).GetValue($lease)
    $enabled=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Microsoft\WindowsApps\chatgpt-desktop.exe'
    Assert-WorkspaceTest ($target -ieq $enabled) 'leased enabled AppExecLink for registered image'
  }finally{$lease.Dispose()}
}
