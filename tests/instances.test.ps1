# Windows PowerShell 5.1. Fixed CIM snapshots only, with no client or profile access.
$ErrorActionPreference='Stop'
$engine=Join-Path (Split-Path -Parent $PSScriptRoot) 'engine'
. (Join-Path $engine 'Windows.ps1')
. (Join-Path $engine 'Instances.ps1')

$codex=[pscustomobject]@{Executable='C:\PRIVATE Store\app\ChatGPT.exe'}
$program=ConvertTo-DreamSkinProcessArgument $codex.Executable
$stamp=([datetime]::new(2026,4,5,6,7,8)).AddTicks(123450)
$script:sample=@()
$script:sessionNumber=37
$script:failQuery=$false
$script:polls=0
$script:sleeps=0
function Start-Sleep($Milliseconds){
  if($Milliseconds -ne 200){throw 'Unexpected retry pause'}
  $script:sleeps++
}

function Get-Process($Id,$ErrorAction){
  if($Id -ne $PID -or $ErrorAction -ne 'Stop'){throw 'Unexpected process lookup'}
  [pscustomobject]@{SessionId=$script:sessionNumber}
}
function Get-CimInstance($ClassName,$Filter,$Property,$ErrorAction){
  if($ClassName -ne 'Win32_Process' -or $Filter -ne "Name = 'ChatGPT.exe' AND SessionId = 37" -or
     $ErrorAction -ne 'Stop'){throw 'Unexpected CIM scope'}
  foreach($field in 'ProcessId','CreationDate','ExecutablePath','CommandLine','ParentProcessId','SessionId'){
    if($Property -notcontains $field){throw 'Incomplete CIM projection'}
  }
  if($script:failQuery){throw 'PRIVATE provider failure C:\PRIVATE\ChatGPT.exe --type=fixture'}
  $script:polls++
  $script:sample
  if($script:polls -eq 1 -and $script:nextSnapshot){$script:sample=$script:nextSnapshot}
}
function New-InstanceSample($Number,$Line=$program){
  [pscustomobject]@{
    ProcessId=[uint32]$Number
    CreationDate=$stamp
    ExecutablePath=$codex.Executable
    CommandLine=$Line
    ParentProcessId=[uint32]71
    SessionId=[uint32]37
  }
}
function Assert-Refusal($Operation,$Reason){
  $message=''
  try {
    & $Operation *>&1 | ForEach-Object {throw 'Unexpected output before refusal'}
  }catch{$message=$_.Exception.Message}
  if($message -notmatch $Reason -or $message -notmatch '保存工作.*原生托盘.*退出' -or
     $message -match 'PRIVATE|--type=|[A-Za-z]:\\'){
    throw "Expected a private refusal with tray guidance matching $Reason"
  }
}

if(@(Get-LeafAppRoots $codex).Count -ne 0 -or @(Assert-LeafSingleInstance $codex).Count -ne 0){
  throw 'An empty session should have no output'
}
$main=New-InstanceSample 101
$expected=[pscustomobject]@{ProcessId=101;CreationDate=$stamp}
Assert-Refusal {Assert-LeafSingleInstance $codex $expected} '已退出'

# Only a complete switch argument can classify a helper.
foreach($suffix in @(
  ' --type=renderer',
  ' "--type=utility"',
  ' --type="gpu-process"',
  ' --ty"pe"=utility',
  "`t--type=renderer`t--flag",
  ' --log="C:\PRIVATE folder\\" --type=renderer',
  ' --note="PRIVATE --type=renderer" --type=utility'
)){
  $child=New-InstanceSample 202 ($program+$suffix)
  $child.ParentProcessId=$main.ProcessId
  $script:sample=@($child)
  if(@(Get-LeafAppRoots $codex).Count -or @(Assert-LeafSingleInstance $codex).Count){
    throw 'A helper was counted as a main instance'
  }
  $script:sample=@($child,$main)
  $roots=@(Get-LeafAppRoots $codex)
  if($roots.Count -ne 1 -or ![object]::ReferenceEquals($roots[0],$main)){
    throw 'The original main CIM object must be returned unchanged'
  }
  if(@(Assert-LeafSingleInstance $codex $expected).Count){throw 'A matching assertion emitted output'}
}

foreach($line in @(
  'ChatGPT.exe',
  '"C:\PRIVATE --type=renderer\ChatGPT.exe" --flag',
  ($program+' --note=--type=renderer'),
  ($program+' --user-data-dir="C:\PRIVATE folder --type=renderer"'),
  ($program+' "--note=PRIVATE --type=renderer"'),
  ($program+' --note="PRIVATE \" --type=renderer tail"'),
  ($program+' --note=""--type=utility'),
  ($program+' -- --type=renderer'),
  ($program+' --other-type=renderer')
)){
  $row=New-InstanceSample 101 $line
  $row.ExecutablePath=$codex.Executable.ToUpperInvariant()
  $script:sample=@($row)
  if(@(Get-LeafAppRoots $codex).Count -ne 1){throw 'An argument value hid a main process'}
  Assert-Refusal {Assert-LeafSingleInstance $codex} '已有'
}

$other=New-InstanceSample 303
$script:sample=@($other)
Assert-Refusal {Assert-LeafSingleInstance $codex $expected} '身份已变化'
$reused=New-InstanceSample 101
$reused.CreationDate=$stamp.AddTicks(10)
$script:sample=@($reused)
Assert-Refusal {Assert-LeafSingleInstance $codex $expected} '身份已变化'
$script:sample=@($main,$other)
$roots=@(Get-LeafAppRoots $codex)
if($roots.Count -ne 2 -or $roots[0].ProcessId -ne 101 -or $roots[1].ProcessId -ne 303){
  throw 'The main processes were not returned as separate objects'
}
Assert-Refusal {Assert-LeafSingleInstance $codex} '多个'
Assert-Refusal {Assert-LeafSingleInstance $codex $expected} '多个'

# A later unreadable row invalidates the whole snapshot, even after a match.
$other.ExecutablePath='C:\PRIVATE other\ChatGPT.exe'
Assert-Refusal {Get-LeafAppRoots $codex} '路径不符'
Assert-Refusal {Assert-LeafSingleInstance $codex $expected} '路径不符'
foreach($field in 'ExecutablePath','CreationDate','ProcessId','ParentProcessId','SessionId'){
  $bad=New-InstanceSample 303
  $bad.$field=$null
  $script:sample=@($main,$bad)
  Assert-Refusal {Get-LeafAppRoots $codex} '完整身份'
}
foreach($line in @($null,'','   ','PRIVATE unknown',($program+' --type='),
  ($program+' "--type=renderer'),($program+' --type=renderer --note="PRIVATE'),
  ($program+[char]0+' --type=renderer'))){
  $bad=New-InstanceSample 303 $line
  $script:sample=@($main,$bad)
  Assert-Refusal {Get-LeafAppRoots $codex} '命令行'
}
$script:sample=@()
$script:failQuery=$true
Assert-Refusal {Assert-LeafSingleInstance $codex} '无法读取当前会话'
$script:failQuery=$false
$script:sessionNumber=$null
Assert-Refusal {Get-LeafAppRoots $codex} '无法读取当前会话'
$script:sessionNumber=37
if(@(Assert-LeafSingleInstance $codex).Count){throw 'A prior failure affected a fresh snapshot'}
'PASS  session-scoped instance identity, Windows arguments and private refusals'

# Re-read a whole immutable snapshot when a starting helper has no argv.
# A port mismatch or a persistent unknown must still stop the launch.
& {
  . (Join-Path $engine 'Session.ps1')
  $port=9437;$managed='C:\Test User\LeafVein\profile'
  $tokens=@($codex.Executable)+(Get-LeafIsolatedArguments)
  $cmd=ConvertTo-DreamSkinArgumentLine $tokens
  $listener=[pscustomobject]@{LocalAddress='127.0.0.1';OwningProcess=101}
  function Get-DreamSkinPortListeners {param($Port) $listener}
  foreach($tail in @('',' ',"`t `t")){
    $script:sample=@(New-InstanceSample 101 ($cmd+$tail))
    if((Get-ProfileOwner).ProcessId -ne 101){throw 'Horizontal separator rejected'}
  }
  foreach($bad in @($cmd+"`n",$cmd+"`r`n",$cmd+[char]0,$cmd+' -x',$cmd+' --user-data-dir=elsewhere',
       (' '+$cmd),($cmd -replace '9437','9438'),($cmd -replace 'profile"','profile "'))){
    if(Test-LeafLaunchCommand $bad $tokens){throw 'Additional argument, wrong path or control accepted'}
  }
  $good=New-InstanceSample 101 ($cmd+' ')
  $blank=New-InstanceSample 401 $null
  $child=New-InstanceSample 401 ($program+' --type=renderer')
  foreach($next in @($child,$null)){
    $script:sample=@($good,$blank)
    $script:nextSnapshot=@($good)
    if($next){$script:nextSnapshot+=$next}
    $script:polls=$script:sleeps=0
    $matched=@(Get-ProfileOwner)
    if($matched.Count -ne 1 -or $matched[0].ProcessId -ne 101 -or $script:polls -ne 2 -or $script:sleeps -ne 1){
      throw 'A partial result leaked or the recovered snapshot was ignored'
    }
  }
  $script:nextSnapshot=$null
  $script:sample=@($good,$blank)
  $script:polls=$script:sleeps=0
  Assert-Refusal {Get-ProfileOwner} '命令行'
  if($script:polls -ne 9 -or $script:sleeps -ne 8){throw 'Unbounded retry'}
  $script:sample=@($good,(New-InstanceSample 402 'PRIVATE malformed'))
  $script:polls=0
  Assert-Refusal {Get-ProfileOwner} '命令行'
  if($script:polls -ne 1){throw 'Malformed input retried'}
  $script:sample=@($good)
  foreach($case in @(@('127.0.0.1',202),@('0.0.0.0',101))){
    $listener.LocalAddress=$case[0];$listener.OwningProcess=$case[1]
    $message=''
    try{$null=Get-ProfileOwner}catch{$message=$_.Exception.Message}
    if($message -notlike '端口或窗口归属不符*'){throw 'Accepted mismatched listener'}
  }
  'PASS  trailing separators and bounded blank snapshot retry preserve ownership'
}

# The legacy recovery command can outlive the client and its listener.
# Scope the saved Node worker independently before any force operation.
& {
  $fixtureHandle=[pscustomobject]@{Id=42001;SessionId=38;StartTime=$stamp;HasExited=$false}
  $fixtureHandle|Add-Member ScriptMethod WaitForExit {param($ms) return $this.HasExited}
  $row=[pscustomobject]@{ProcessId=42001;SessionId=38;ExecutablePath='C:\Test\node.exe';
    CommandLine='C:\Test\node.exe C:\Test\injector.mjs --watch --port 9437 --browser-id fixture'}
  $record=[pscustomobject]@{injectorPid=42001;nodePath=$row.ExecutablePath;port=9437;browserId='fixture';
    injectorPath='C:\Test\injector.mjs';injectorStartedAt=$stamp.ToUniversalTime().ToString('o')}
  function Get-Process($Id,$ErrorAction) {
    if($Id -eq $PID){return [pscustomobject]@{SessionId=37}}
    if($Id -ne $fixtureHandle.Id){throw 'Unrelated PID'}
    $fixtureHandle
  }
  function Get-CimInstance($ClassName,$Filter,$ErrorAction){
    if($Filter -ne 'ProcessId = 42001'){throw 'Unexpected query'}
    $row
  }
  function Stop-Process($InputObject,[switch]$Force,$ErrorAction){
    if(![object]::ReferenceEquals($fixtureHandle,$InputObject) -or !$Force){throw 'Unexpected close'}
    $InputObject.HasExited=$true
  }
  foreach($case in @(@(38,38),@(37,38),@(38,37),@($null,37))){
    $row.SessionId=$case[0]
    $fixtureHandle.SessionId=$case[1]
    $msg=''
    try{$null=Stop-DreamSkinRecordedInjector $record}catch{$msg=$_.Exception.Message}
    if($msg -notmatch '当前 Windows 会话' -or $fixtureHandle.HasExited){throw 'Foreign watcher became a cleanup target'}
  }
  $row.SessionId=$fixtureHandle.SessionId=37
  if(!(Stop-DreamSkinRecordedInjector $record) -or !$fixtureHandle.HasExited){throw 'Verified same-session cleanup failed'}
  'PASS  stale helper cleanup refuses another logon and verifies both process handles'
}

# A request that has not finished forwarding must not be treated as the
# original process, nor be killed. Normal cold starts must still return at once.
& {
  function Assert-DreamSkinCodexDirectLaunchTarget($Codex){
    if($Codex.Executable -cne 'C:\LeafVeinFixture\ChatGPT.exe'){throw 'Not a test application'}
  }
  function Start-Process([string]$FilePath,[string]$ArgumentList,[switch]$PassThru,$ErrorAction){
    if(!$PassThru -or $FilePath -cne 'C:\LeafVeinFixture\ChatGPT.exe'){throw 'Unexpected launch'}
    $simulated.args=$ArgumentList
    $simulated
  }
  $fakeApp=[pscustomobject]@{Executable='C:\LeafVeinFixture\ChatGPT.exe'}
  $simulated=[pscustomobject]@{Id=789;limit=0;args='';disposed=0}
  $simulated|Add-Member ScriptMethod WaitForExit {param([int]$ms) $this.limit=$ms;return $false}
  $simulated|Add-Member ScriptMethod Dispose {$this.disposed++}
  $msg=''
  try{$null=Start-DreamSkinCodexDirect -Codex $fakeApp -Arguments @() -Activation}catch{$msg=$_.Exception.Message}
  if($msg -notmatch '唤回请求尚未结束' -or $simulated.limit -ne 6500 -or $simulated.disposed -ne 1 -or $simulated.args){
    throw 'Activation must be bounded, argument-free and refuse an unfinished handoff'
  }
  $simulated.limit=0
  $cold=Start-DreamSkinCodexDirect -Codex $fakeApp -Arguments @('--fixture')
  if($cold -ne 789 -or $simulated.limit -or $simulated.disposed -ne 2 -or $simulated.args -cne '--fixture'){
    throw 'Cold start should return its PID without an activation wait'
  }
  'PASS  timed-out forwarding refuses reuse without waiting on a normal cold launch'
}

. (Join-Path $engine 'Session.ps1')
$recordTime='2026-12-28T08:16:23.0000123Z'
$parsed=ConvertFrom-LeafStateRecord (@{injectorStartedAt=$recordTime;meter=$false}|ConvertTo-Json -Compress)
if($parsed.injectorStartedAt -isnot [string] -or $parsed.injectorStartedAt -cne $recordTime -or $parsed.meter -isnot [bool]){
  throw 'Round-trip changed the saved watcher identity or its meter flag'
}
'PASS exact UTC watcher identity survives JSON on Windows PowerShell and pwsh'
