# Windows PowerShell 5.1. No client, clipboard, Store query or real profile.
param([Parameter(Mandatory)][string]$Root,[Parameter(Mandatory)][string]$Proof)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem,PresentationFramework
$assembly=[Reflection.Assembly]::LoadFile((Get-Item -LiteralPath "$Root\LeafVein.exe").FullName)
$trace=$assembly.GetType('LeafVein.DesktopDiagnostics',$true)
$private=[Reflection.BindingFlags]'NonPublic,Instance'
$static=[Reflection.BindingFlags]'NonPublic,Static'
$hostType=$assembly.GetType('LeafVein.DesktopHost',$true)
$edition=$hostType.GetProperty('Edition',$static).GetValue($null)
$version=$hostType.GetProperty('Version',$static).GetValue($null)
$store=$assembly.GetType('LeafVein.WorkspaceStore',$true)
[string]$caseHome=Join-Path $Proof ('PROFILE_FAKE_'+[guid]::NewGuid().ToString('N'))
[void][IO.Directory]::CreateDirectory($caseHome)
$secret='ACCOUNT_FAKE_61 CHAT_FAKE_782 Z:\private\USER_FAKE_B\SECRET_TEMP.txt'
function Assert-Trace($check,[string]$what){if(!$check){throw "diagnostics $what"}}
function Assert-Clean([string]$text){
  Assert-Trace ($text -notmatch 'FAKE_|SECRET_TEMP|Z:\\|[A-Za-z]:\\|example\.org|OpenAI.Codex|token=|Bearer') 'unsafe text'
}
function New-Trace{
  $trace.GetConstructor($private,$null,[type[]]@([string]),$null).Invoke([object[]]@($caseHome.PSObject.BaseObject))
}
function Invoke-Trace($target,[string]$name,[object[]]$values=@()){
  for($i=0;$i -lt $values.Length;$i++){if($null -ne $values[$i]){$values[$i]=$values[$i].PSObject.BaseObject}}
  $trace.GetMethod($name,$private).Invoke($target,$values)
}
function Read-Case($target,$code){
  $report=Invoke-Trace $target Report
  $brief=$report.Summary()
  $json=$report.Snapshot()
  Assert-Clean ($brief+$json+(Invoke-Trace $target Advice))
  Assert-Trace ($brief.Contains($code) -and $json.Contains($code)) "missing $code ($brief)"
  return $report
}

foreach($mode in 'Workspace','Isolated'){
  foreach($case in @(
    @($true,$false,$true,'LV-STORE-ACCESS','failed'),
    @($true,$false,$false,'LV-USAGE-MISSING','failed'),
    @($false,$false,$false,'LV-USAGE-DISABLED','skipped'),
    @($true,$true,$false,'LV-OK','ok')
  )){
    $d=New-Trace
    Invoke-Trace $d Context @($mode,$null)
    Invoke-Trace $d Usage @($case[0],$case[1],$case[2])
    $report=Read-Case $d $case[3]
    $step=($report.Snapshot()|ConvertFrom-Json).steps
    Assert-Trace ($step.Count -eq 1 -and $step[0].stage -ceq 'usage' -and
      $step[0].code -ceq $case[3] -and $step[0].outcome -ceq $case[4]) "optional usage $mode $($case[3])"
    if($case[2]){
      Assert-Trace ($report.Summary().Contains('读取受限') -and !$report.Summary().Contains('LV-USAGE-MISSING')) 'access distinct from missing'
    }
  }
  "PASS $mode usage denied, missing, disabled and ready"
}
$cases=0
foreach($field in 'Name','FamilyName','FullName','Architecture','IsDevelopmentMode','SignatureKind','Status','Status.VerifyIsOK()','Publisher','Version'){
  foreach($denied in $true,$false){
    $read=[Func[string]]{if($denied){throw [UnauthorizedAccessException]::new($secret)}return $secret}
    $valid=[Predicate[string]]{param($v) return $false}
    $fault=$null
    try{
      $method=$store.GetMethod('IdentityField',$static).MakeGenericMethod([string])
      [void]$method.Invoke($null,[object[]]@($field,$read.PSObject.BaseObject,$valid.PSObject.BaseObject,'invalid'))
    }catch{$fault=$_.Exception.GetBaseException()}
    Assert-Trace ($null -ne $fault.Data['StoreCode']) "identity field $field"
    $fault.Data['ResolveClient']=$true
    $d=New-Trace
    Invoke-Trace $d Step @('store')
    Invoke-Trace $d Fail @($fault)
    $report=Read-Case $d $(if($denied){'LV-STORE-ACCESS'}else{$fault.Data['StoreCode']})
    $brief=$report.Summary()
    Assert-Trace ($brief.Contains($field) -and ($brief.Contains('HRESULT') -eq $denied)) "short cause $brief"
    $cases++
  }
}
"PASS $cases Store mismatches and denied properties"
$checkType=$store.GetNestedType('RootCheck',[Reflection.BindingFlags]::NonPublic)
foreach($step in @(@('Target','安装目录指向'),@('Volume','安装盘与商店目录'),@('Registration','当前用户的应用登记'),@('Contents','应用文件与清单位置'))){
  foreach($denied in $false,$true){
    $fault=[InvalidOperationException]::new($secret)
    $fault.Data['StoreCode']='LV-STORE-ROOT'
    $fault.Data['RootCheck']=[Enum]::Parse($checkType,$step[0])
    $fault.Data['StoreVersion']=[version]'26.1218.6710.0'
    $fault.Data['AccessDenied']=$denied
    $fault.Data['ResolveClient']=$true
    $d=New-Trace
    Invoke-Trace $d Step @('store')
    Invoke-Trace $d Fail @($fault)
    $report=Read-Case $d $(if($denied){'LV-STORE-ACCESS'}else{'LV-STORE-ROOT'})
    $text=Invoke-Trace $d Advice
    Assert-Trace ($report.Summary().Contains('26.1218.6710.0') -and $report.Summary().Contains('安装目录归属')) 'root version and field'
    Assert-Trace ($text.Contains($step[1]) -and ($text.Contains('读取被拒') -eq $denied)) 'root failure checkpoint'
  }
}
'PASS four Store root checkpoints and access denial, version preserved without paths'
$d=New-Trace
Invoke-Trace $d Step @('connect')
Invoke-Trace $d Fail @([IO.IOException]::new($secret+' 诊断码 LV-W-EXIT'))
$report=Read-Case $d 'LV-W-EXIT'
Assert-Trace ((Invoke-Trace $d Advice).Contains('ChatGPT 已退出') -and !$report.Summary().Contains('LV-W-INIT')) 'early exit advice'
Assert-Trace ($report.Summary().Contains('提前退出') -and !$report.Summary().Contains('正常退出客户端后')) 'closed client recovery'
'PASS closed client reported without private details or a second launch'
$missingWindow=$assembly.GetType('LeafVein.WorkspaceProcesses+WindowUnavailable',$true)
foreach($mode in 'Workspace','Isolated'){
  $d=New-Trace
  Invoke-Trace $d Context @($mode,$null)
  Invoke-Trace $d Step @('connect')
  Invoke-Trace $d Fail @([Activator]::CreateInstance($missingWindow,$true))
  $null=Read-Case $d $(if($mode -eq 'Workspace'){'LV-W-OWNER'}else{'LV-I-OWNER'})
  $text=Invoke-Trace $d Advice
  Assert-Trace ($text.Contains('ChatGPT 托盘') -and $text.Contains('原窗口') -and !$text.Contains('退出')) 'tray recovery advice'
}
'PASS unavailable window preserves the session and suggests opening it from the tray'
$missingAlias=$assembly.GetType('LeafVein.WorkspaceAlias+NotRegistered',$true)
foreach($stage in 'launch','owner'){
  $d=New-Trace
  Invoke-Trace $d Context @('Workspace',$null)
  Invoke-Trace $d Step @($stage)
  $fault=[Activator]::CreateInstance($missingAlias,$true)
  $fault.Data['detail']=$secret
  Invoke-Trace $d Fail @($fault)
  $report=Read-Case $d 'LV-W-ALIAS'
  $summary=$report.Summary()
  Assert-Trace ($report.Snapshot().Contains('LV-W-ALIAS')) 'alias code retained when exported'
  Assert-Clean $summary
  Assert-Trace ($summary.Contains('LV-W-ALIAS') -and !(($summary+$report.Snapshot()).Contains('LV-W-HANDSHAKE'))) 'alias diagnosis'
  foreach($value in @($summary,(Invoke-Trace $d Advice))){
    Assert-Trace ($value.Contains('应用执行别名') -and $value.Contains('chatgpt-desktop.exe')) 'specific alias guidance'
  }
}
$d=New-Trace
Invoke-Trace $d Step @('launch')
Invoke-Trace $d Fail @([IO.IOException]::new($secret+' '+$fault.Message))
$report=Read-Case $d 'LV-W-HANDSHAKE'
Assert-Trace (!$report.Summary().Contains('LV-W-ALIAS') -and !(Invoke-Trace $d Advice).Contains('chatgpt-desktop.exe')) 'untrusted text cannot select the alias advice'
'PASS alias advice and summary limited to the registered exception type'
foreach($item in @(@('LV-W-SPAWN EPERM uv=-4048','运行库代码 -4048'),@('LV-W-STATUS','LV-W-STATUS'),@('LV-W-STORAGE','LV-W-STORAGE'),@('LV-W-TIMEOUT','LV-W-TIMEOUT'),@('LV-I-OWNER','LV-I-OWNER'))){
  $d=New-Trace
  Invoke-Trace $d Step @('launch')
  Invoke-Trace $d Fail @([IO.IOException]::new($secret+' 诊断码 '+$item[0]))
  $report=Read-Case $d ($item[0].Split(' ')[0])
  Assert-Trace ($report.Summary().Contains($item[1])) 'workspace reason'
}
$d=New-Trace
Invoke-Trace $d Step @('connect')
Invoke-Trace $d Fail @([ComponentModel.Win32Exception]::new(5,$secret))
Assert-Trace ((Invoke-Trace $d Report).Summary().Contains('Win32代码 5')) 'Win32 disambiguation'
"PASS filtered Win32 and runtime codes"

$d=New-Trace
Invoke-Trace $d Context @('Workspace','Z:\PROFILE_FAKE_001\OpenAI.Codex_26.1218.6710.0_x64__why\app\ChatGPT.exe')
foreach($stage in 'store','owner','theme','launch','connect'){Invoke-Trace $d Step @($stage)}
Invoke-Trace $d Note @('usage','LV-USAGE-DISABLED','skipped')
Invoke-Trace $d Note @('log','LV-W-LOG','failed')
Invoke-Trace $d Note @('connect','LV-W-RELAY','recovered')
Invoke-Trace $d Connected @('active')
Invoke-Trace $d Done @('active')
$id=$trace.GetProperty('RunId',$private).GetValue($d)
$report=Invoke-Trace $d Last @($id)
$brief=$report.Summary()
foreach($expected in @('未授权','代存','26.1218.6710.0','LV-W-LOG',$edition,$version,'workspace','zip')){
  Assert-Trace ($brief.Contains($expected)) "missing $expected in $brief"
}
Assert-Trace ($null -eq (Invoke-Trace $d Last @([guid]::NewGuid().ToString('N')))) 'stale binding'
$record="$caseHome\diagnostics-v1\$edition\last-run.json"
$lock=[IO.File]::Open($record,'Open','ReadWrite','None')
try{
  $other=New-Trace
  Invoke-Trace $other Connected @('active')
  Assert-Trace (!(Invoke-Trace $other Save)) 'optional write refused'
  Assert-Trace ($null -eq (Invoke-Trace $other Last @($id))) 'locked record'
}finally{$lock.Dispose()}
$new=New-Trace
Invoke-Trace $new Connected @('reused')
Assert-Trace (!(Invoke-Trace $new Save) -and (Invoke-Trace $new Last @($id)).Summary() -ceq $brief) 'second click erased record'
"PASS locked optional storage, stale and repeat"

$runtimeState=Invoke-Trace $d Last @($id)
$runtime=$trace.GetMethod('Runtime',$static)
$runtime.Invoke($null,[object[]]@($runtimeState.PSObject.BaseObject,'1','muted'))
Assert-Trace ($runtimeState.Summary() -match '已静音' -and $runtimeState.Summary() -match '暂无额度数据') 'disabled audio and missing usage'
$runtime.Invoke($null,[object[]]@($runtimeState.PSObject.BaseObject,$secret,'failed'))
Assert-Trace ($runtimeState.Summary() -match '声音组件不可用') 'audio failure'
Assert-Clean $runtimeState.Summary()
$files=$assembly.GetType('LeafCore.DiagnosticFile',$true)
$destination="$Proof\LeafVein-$version-$edition.zip"
$program="$caseHome\program"
[void][IO.Directory]::CreateDirectory($program)
function Export-Trace($path){
  $files.GetMethod('ExportNew').Invoke($null,[object[]]@($report.PSObject.BaseObject,$path.PSObject.BaseObject,[string[]]@($program)))
}
Export-Trace $destination
foreach($bad in @("$program\unsafe.zip",$destination,"$caseHome\absent\unsafe.zip")){
  $rejected=$false
  try{Export-Trace $bad}catch{$rejected=$true}
  Assert-Trace $rejected 'write boundary'
}
$archive=[IO.Compression.ZipFile]::OpenRead($destination)
try{
  Assert-Trace ($archive.Entries.Count -eq 2) 'unexpected archive member'
  foreach($entry in $archive.Entries){
    Assert-Trace ($entry.FullName -cin @('summary.txt','steps.json')) 'member name'
    $reader=[IO.StreamReader]::new($entry.Open())
    try{$value=$reader.ReadToEnd()}finally{$reader.Dispose()}
    Assert-Clean ($value+$entry.FullName+$archive.ToString()+[IO.Path]::GetFileName($destination))
    if($entry.FullName -ceq 'summary.txt'){
      Assert-Trace ($value -ceq $brief) 'summary drift'
    }else{
      Assert-Trace ($value -ceq $report.Snapshot() -and !$value.Contains($id)) 'steps drift'
    }
  }
}finally{$archive.Dispose()}
Assert-Trace (!(Get-ChildItem -LiteralPath $caseHome -Recurse -Force -File -Filter '*.tmp')) 'partial export'
"PASS $version $edition archive exact two allowlisted members and no paths"
