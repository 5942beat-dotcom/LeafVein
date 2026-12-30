# Windows PowerShell 5.1 x64. Inspect the compiled portable launcher using
# synthetic inputs only. Never invoke Main, WMI, the TCP tables or HTTP.
param([Parameter(Mandatory)][string]$Root)
$ErrorActionPreference='Stop'
$path=(Get-Item -LiteralPath (Join-Path $Root 'LeafVein.exe')).FullName
$assembly=[Reflection.Assembly]::LoadFile($path)
$flags=[Reflection.BindingFlags]'Static, NonPublic'
$instanceFlags=[Reflection.BindingFlags]'Instance, NonPublic'
$processes=$assembly.GetType('LeafVein.WorkspaceProcesses',$true)
$peer=$assembly.GetType('LeafVein.IsolatedPeer',$true)
$listenerType=$assembly.GetType('LeafVein.Listener',$true)
function Assert-Case($Condition,[string]$Label){
  if(!$Condition){throw "FAIL $Label"}
}
function Assert-Rejected([scriptblock]$Action,[string]$Label){
  try{$null=& $Action}catch{
    $cause=$_.Exception.GetBaseException()
    if($cause -is [IO.InvalidDataException] -or $cause -is [InvalidOperationException]){return}
    throw
  }
  throw "FAIL accepted $Label"
}
foreach($name in 'RequireNone','FindIsolated','VerifyIsolated','MatchesWatcher'){
  Assert-Case ($null -ne $processes.GetMethod($name,$flags)) $name
}
foreach($name in 'Free','Identify'){
  Assert-Case ($null -ne $peer.GetMethod($name,$flags)) $name
}
$exe='C:\Fixture Store\App\ChatGPT.exe'
$profileDir='C:\Fixture User\LeafVein\profile'
$cmd='"'+$exe+'" --remote-debugging-address=127.0.0.1 --remote-debugging-port=9437 "--user-data-dir='+$profileDir+'"'
$isolated=$processes.GetMethod('IsolatedCommand',$flags)
function Test-IsolatedLine([string]$Line){
  $isolated.Invoke($null,[object[]]@($Line,$exe,$profileDir))
}
Assert-Case (Test-IsolatedLine $cmd) 'exact isolated command'
Assert-Case (Test-IsolatedLine ($cmd+" `t")) 'horizontal separators'
foreach($bad in @((' '+$cmd),($cmd+' --extra'),($cmd+' --user-data-dir=other'),($cmd+' --type=renderer'),
  ($cmd+"`n"),($cmd+[char]0),$cmd.Replace('127.0.0.1','0.0.0.0'),$cmd.Replace('9437','9438'),
  $cmd.Replace('profile','another'),$cmd.Replace('--remote-debugging-port','--REMOTE-debugging-port'),
  $cmd.Replace('Fixture Store','Foreign Store'),$cmd.Replace('"--user-data-dir=','--user-data-dir="'),
  ('"'+$exe+'" --remote-debugging-pipe'))){
  Assert-Case (!(Test-IsolatedLine $bad)) 'reject foreign or altered isolated command'
}
Assert-Case (!$isolated.Invoke($null,[object[]]@($cmd,$exe,''))) 'missing profile'
'PASS isolated command boundaries'

$birth=[datetime]::ParseExact('2026-12-01T01:02:03.1234567Z','o',[Globalization.CultureInfo]::InvariantCulture,[Globalization.DateTimeStyles]::RoundtripKind)
$created=$birth.AddTicks(-7)
$recordType=$processes.GetNestedType('Instance',[Reflection.BindingFlags]::NonPublic)
function New-Record([int]$Id,[int]$Session,[datetime]$Created,[string]$Command){
  $row=[Activator]::CreateInstance($recordType,$true)
  $recordType.GetField('Id',$instanceFlags).SetValue($row,$Id)
  $recordType.GetField('Parent',$instanceFlags).SetValue($row,17)
  $recordType.GetField('Session',$instanceFlags).SetValue($row,$Session)
  $recordType.GetField('Created',$instanceFlags).SetValue($row,$Created)
  $recordType.GetField('Command',$instanceFlags).SetValue($row,$Command)
  return $row
}
$original=New-Record 101 7 $created $cmd
$same=$processes.GetMethod('SameIsolated',$flags)
function Test-Record($Current,[datetime]$Started){
  $same.Invoke($null,[object[]]@($original,$Current,101,7,$Started))
}
Assert-Case (Test-Record (New-Record 101 7 $created $cmd) $birth) 'same root at WMI precision'
Assert-Case (!$same.Invoke($null,[object[]]@($original,$null,101,7,$birth))) 'exited root'
Assert-Case (!(Test-Record (New-Record 102 7 $created $cmd) $birth)) 'different PID'
Assert-Case (!(Test-Record (New-Record 101 8 $created $cmd) $birth)) 'different session'
Assert-Case (!(Test-Record (New-Record 101 7 $created.AddTicks(10) $cmd) $birth.AddTicks(10))) 'recycled PID'
Assert-Case (!(Test-Record (New-Record 101 7 $created ($cmd+' ')) $birth)) 'changed snapshot'
Assert-Case (!(Test-Record $original $birth.AddTicks(10))) 'different live creation time'
'PASS isolated process identity'

$node='C:\Fixture Package\runtime\node.exe'
$injector='C:\Fixture Package\engine\scripts\injector.mjs'
$active='C:\Fixture User\LeafVein\active'
$identity='A.b-9_0'
$watch='"'+$node+'" "'+$injector+'" --watch --port 9437 --browser-id '+$identity+' --theme-dir "'+$active+'"'
$watcher=$processes.GetMethod('WatcherCommand',$flags)
function Test-WatcherLine([string]$Line){
  $watcher.Invoke($null,[object[]]@($Line,$node,$injector,$active,$identity))
}
Assert-Case (Test-WatcherLine $watch) 'watcher'
Assert-Case (Test-WatcherLine ($watch+' --cold-opening')) 'cold watcher'
foreach($bad in @(($watch+' --cold-opening --cold-opening'),($watch+' --extra'),($watch+' --port 9437'),
  $watch.Replace('9437','9438'),$watch.Replace('A.b','a.b'),$watch.Replace('--watch','--verify'),
  $watch.Replace('active','other'),$watch.Replace('injector.mjs','other.mjs'),$watch.Replace('node.exe','other.exe'),
  $watch.Replace('--watch','--cold-opening --watch'),$watch.Replace('--port 9437','--port=9437'),($watch+"`r`n"))){
  Assert-Case (!(Test-WatcherLine $bad)) 'reject changed watcher arguments'
}
$stamp=$birth.ToString('o',[Globalization.CultureInfo]::InvariantCulture)
$start=$processes.GetMethod('WatcherStart',$flags)
Assert-Case ($start.Invoke($null,[object[]]@($created,$birth,$stamp))) 'exact UTC record'
foreach($bad in @($birth.AddTicks(1).ToString('o'),$stamp.TrimEnd('Z'),($stamp+' '),'',($stamp+'Z'))){
  Assert-Case (!$start.Invoke($null,[object[]]@($created,$birth,$bad))) 'reject altered timestamp including one tick'
}
Assert-Case (!$start.Invoke($null,[object[]]@($created.AddTicks(10),$birth,$stamp))) 'watcher WMI creation mismatch'
'PASS watcher command and UTC identity'

function New-ListenerRow([string]$Address,[uint32]$Owner){
  $row=[Activator]::CreateInstance($listenerType)
  [void]$listenerType.GetProperty('LocalAddress').GetSetMethod($true).Invoke($row,[object[]]@($Address))
  [void]$listenerType.GetProperty('OwningProcess').GetSetMethod($true).Invoke($row,[object[]]@($Owner))
  return $row
}
$local=New-ListenerRow '127.0.0.1' 101
$foreign=New-ListenerRow '127.0.0.1' 102
$wildcard=New-ListenerRow '0.0.0.0' 101
$v6=New-ListenerRow '::1' 101
$script:owners=[LeafVein.Listener[]]@($local)
$script:changeAt=0
$script:version='{"Browser":"Fixture","webSocketDebuggerUrl":"ws://127.0.0.1:9437/devtools/browser/A.b-9_0"}'
$page='{"type":"page","id":"P-1","url":"app://-/index.html?fixture","webSocketDebuggerUrl":"ws://127.0.0.1:9437/devtools/page/P-1"}'
$script:targets='['+$page+']'
$snapshot=[Func[LeafVein.Listener[]]]{
  $script:checks++
  if($script:checks -eq $script:changeAt){return ,([LeafVein.Listener[]]@($foreign))}
  return ,$script:owners
}
$read=[Func[bool,byte[]]]{
  param([bool]$List)
  if($List){$script:requests+='L';$body=$script:targets}else{$script:requests+='V';$body=$script:version}
  return ,([Text.Encoding]::UTF8.GetBytes($body))
}
$handshake=$peer.GetMethod('Handshake',$flags)
function Invoke-Fixture([bool]$OwnerOnly=$false,[int]$Expected=101){
  $script:checks=0
  $script:requests=''
  $handshake.Invoke($null,[object[]]@($Expected,$OwnerOnly,$snapshot,$read))
}
Assert-Case ((Invoke-Fixture) -ceq $identity -and $script:requests -ceq 'VL' -and $script:checks -eq 3) 'verified page handshake'
$script:targets='[]'
Assert-Case ($null -eq (Invoke-Fixture)) 'renderer not ready'
Assert-Case ((Invoke-Fixture $true) -ceq $identity -and $script:requests -ceq 'V' -and $script:checks -eq 2) 'owner only skips targets'
$script:targets='['+$page+']'
$script:owners=[LeafVein.Listener[]]@()
Assert-Case ($null -eq (Invoke-Fixture) -and !$script:requests) 'no listener, no request'
foreach($rows in @(@($foreign),@($wildcard),@($v6),@($local,$local),@($local,$foreign),@($local,$v6))){
  $script:owners=[LeafVein.Listener[]]$rows
  Assert-Rejected {Invoke-Fixture} 'ambiguous or foreign listener'
  Assert-Case (!$script:requests) 'ownership required before first request'
}
$script:owners=[LeafVein.Listener[]]@($local)
Assert-Rejected {Invoke-Fixture $false 0} 'zero PID'
Assert-Case (!$script:requests) 'invalid PID makes no request'
$script:changeAt=2
Assert-Rejected {Invoke-Fixture} 'changed owner before target list'
Assert-Case ($script:requests -ceq 'V') 'stop before list on changed owner'
Assert-Rejected {Invoke-Fixture $true} 'changed owner after version'
$script:changeAt=3
Assert-Rejected {Invoke-Fixture} 'changed owner after list'
$script:changeAt=0
'PASS exclusive loopback ownership before and after requests'

$goodVersion=$script:version
foreach($bad in @($goodVersion.Replace('127.0.0.1','192.0.2.1'),$goodVersion.Replace('127.0.0.1','user@127.0.0.1'),
  $goodVersion.Replace('9437','9438'),$goodVersion.Replace('ws://','wss://'),$goodVersion.Replace('/browser/','/page/'),
  $goodVersion.Replace($identity,'..'),$goodVersion.Replace($identity,('a'*201)),$goodVersion.Replace($identity,'a/b'),
  $goodVersion.Replace($identity,'a?x'),$goodVersion.Replace($identity,'a#x'),$goodVersion.Replace($identity,'a%2Fb'),
  $goodVersion.Replace('{','{"webSocketDebuggerUrl":"ws://localhost:9437/devtools/browser/other",'),
  '[]','{}','{"webSocketDebuggerUrl":42}','{"webSocketDebuggerUrl":')){
  $script:version=$bad
  Assert-Rejected {Invoke-Fixture} 'invalid browser identity'
  Assert-Case ($script:requests -ceq 'V') 'invalid version never reaches list'
}
$script:version=$goodVersion
foreach($url in 'app://codex/','app://codex/index.html#fixture','app://-/index.html'){
  $script:targets='['+$page.Replace('app://-/index.html?fixture',$url)+']'
  Assert-Case ((Invoke-Fixture) -ceq $identity) 'supported workspace URL'
}
foreach($bad in @($page.Replace('app://-/index.html','app://-/other.html'),$page.Replace('app://-','https://example.invalid'),
  $page.Replace('"page"','"worker"'),$page.Replace('/page/P-1','/page/p-1'),$page.Replace('/page/','/browser/'),
  $page.Replace('9437','9438'),$page.Replace('127.0.0.1','192.0.2.1'),$page.Replace('"id":"P-1"','"id":1'))){
  $script:targets='['+$bad+']'
  Assert-Case ($null -eq (Invoke-Fixture)) 'unrelated or invalid target cannot prove readiness'
}
$script:targets='['+$page+','+$page+']'
Assert-Rejected {Invoke-Fixture} 'duplicate page identity'
$script:targets='{}'
Assert-Rejected {Invoke-Fixture} 'target list must be an array'
'PASS browser and application page parsing'

$readBody=$peer.GetMethod('ReadBody',$flags)
function Test-Body([int]$Count,[long]$Length){
  $stream=[IO.MemoryStream]::new([byte[]]::new($Count))
  try{$readBody.Invoke($null,[object[]]@($stream,$Length)).Length}finally{$stream.Dispose()}
}
Assert-Case ((Test-Body 12 -1) -eq 12) 'bounded unknown length response'
Assert-Case ((Test-Body 262144 262144) -eq 262144) 'response at limit'
Assert-Rejected {Test-Body 262145 -1} 'oversized streamed response'
Assert-Rejected {Test-Body 0 262145} 'oversized declared response'
Assert-Rejected {Test-Body 5 6} 'truncated response'
'PASS bounded response bodies'
