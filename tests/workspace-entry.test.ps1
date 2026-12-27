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
$match=$aliasType.GetMethod('Matches',$flags)
function Test-AliasData([byte[]]$Bytes,[int]$Count){
  $match.Invoke($null,[object[]]@($Bytes,$Count,$client))
}
foreach($record in @(
  @($family,"$family!App",$client,'0',$true,'correct binding'),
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
$command=$processType.GetMethod('Matches',$flags)
$expected=[string[]]@($client,'--remote-debugging-pipe')
$line='"'+$client+'" --remote-debugging-pipe'
Assert-WorkspaceTest ($command.Invoke($null,[object[]]@($line,1,$expected))) 'exact child command'
foreach($bad in @(($line+' --type=renderer'),('x'+$line),($line+' --user-data-dir=elsewhere'))){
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
if($CheckStore){
  $app=$store.GetMethod('Resolve',$flags).Invoke($null,$null)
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
