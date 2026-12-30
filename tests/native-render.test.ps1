# Windows PowerShell 5.1 x64. 仅反射解压包中的三个静态方法，不启动客户端。
param([Parameter(Mandatory)][string]$Root)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Web.Extensions
$package=(Get-Item -LiteralPath $Root).FullName
$assembly=[Reflection.Assembly]::LoadFile([IO.Path]::Combine($package,'LeafVein.exe'))
$flags=[Reflection.BindingFlags]'Static,NonPublic'
$isolated=$assembly.GetType('LeafVein.IsolatedEntry',$true)
$desktop=$assembly.GetType('LeafVein.DesktopHost',$true)
$render=$isolated.GetMethod('RenderResult',$flags)
$argumentsMethod=$isolated.GetMethod('Arguments',$flags)
$setup=$desktop.GetMethod('Setup',$flags)
if(!$render -or !$argumentsMethod -or !$setup){throw 'Missing native render, argument or setup contract'}

$serializer=[System.Web.Script.Serialization.JavaScriptSerializer]::new()
$serializer.MaxJsonLength=524288
$serializer.RecursionLimit=20
$mapType=[Collections.Generic.Dictionary[string,object]]

function Assert-Same($Expected,$Actual,[string]$Label){
  if(![object]::Equals($Expected,$Actual)){throw "FAIL $Label (expected [$Expected], received [$Actual])"}
}
function Assert-Rejected($Method,[object[]]$Values,[type[]]$Reasons,[string]$Label){
  try{$null=$Method.Invoke($null,$Values)}catch{
    $cause=$_.Exception.GetBaseException()
    foreach($reason in $Reasons){if($cause -is $reason){return}}
    throw
  }
  throw "FAIL accepted $Label"
}
function Assert-Render($Report,[int]$Code,$Expected,[string]$Label){
  $actual=$render.Invoke($null,[object[]]@($Report,$Code))
  Assert-Same $Expected $actual "RenderResult $Label"
}
function Assert-Required($Report,$Fields,[string]$Name,[object[]]$Invalid,[int]$Code=0){
  if(!$Fields.ContainsKey($Name)){throw "Missing fixture field $Name"}
  $original=$Fields[$Name]
  try{
    [void]$Fields.Remove($Name)
    Assert-Render $Report $Code $null "missing $Name"
    $Fields[$Name]=$null
    Assert-Render $Report $Code $null "null $Name"
    foreach($value in $Invalid){
      $Fields[$Name]=$value
      Assert-Render $Report $Code $null "invalid $Name [$value]"
    }
  }finally{$Fields[$Name]=$original}
}

# 只读取包内版本常量。样本保留 injector.mjs 中 runOneShot 和 verifySession 的回执层级。
$source=[IO.File]::ReadAllText([IO.Path]::Combine($package,'engine\scripts\injector.mjs'),[Text.Encoding]::UTF8)
$versionMatch=[regex]::Match($source,'(?m)^const\s+SKIN_VERSION\s*=\s*"([^"]+)"')
if(!$versionMatch.Success){throw 'Missing packaged injector SKIN_VERSION'}
$skinVersion=$serializer.Serialize($versionMatch.Groups[1].Value)
$visible=@"
{
  "mode":"verify","port":9437,
  "targets":[{
    "targetId":"fixture-page-1",
    "markers":{"shell":true,"sidebar":true,"composer":true,"main":false,"thread":true,"generic":true},
    "result":{
      "setupFailed":false,"installed":true,"version":$skinVersion,"expectedVersion":$skinVersion,
      "themeId":"leafvein","expectedThemeId":"leafvein",
      "revision":"0123456789abcdef0123","expectedRevision":"0123456789abcdef0123",
      "styleMode":"adopted","stylePresent":true,"mediaType":"image",
      "scope":{"level":"L1","baseState":"thread","missingL1":[]},
      "businessClassPollution":0,"homePresent":false,"homeComposerPass":true,
      "nativeWindow":{"pass":true,"bound":true,"windowId":7,"state":"normal","width":1280,"height":800,"reason":null},
      "documentVisibility":"visible","documentHidden":false,
      "viewport":{"width":1280,"height":760},"documentOverflow":{"x":false,"y":false},
      "readiness":{"windowPass":true,"documentPass":true,"viewportPass":true,"structurePass":true,
                   "nativeWindowPass":true,"fallbackWindowPass":false,"visibilityDeferred":false},
      "pass":true
    }
  }]
}
"@
$report=$serializer.Deserialize($visible,$mapType)
$target=$report['targets'][0]
$page=$target['result']
$ready=$page['readiness']
Assert-Render $report 0 'active' 'visible verified page'
Assert-Render $report 1 $null 'nonzero exit'
Assert-Render $report 2 $null 'failed verification with a target'
Assert-Required $report $report 'mode' @('once','watch','Verify',1)
Assert-Required $report $report 'port' @(9438,'9437',0,$true)
Assert-Required $report $report 'targets' @('[]',42,$false)
Assert-Required $report $target 'result' @('active',1,$true)
foreach($key in 'pass','installed','stylePresent'){
  Assert-Required $report $page $key @($false,'true',1)
}
Assert-Required $report $page 'version' @('','wrong',42)
Assert-Required $report $page 'expectedVersion' @('','wrong',42)
Assert-Required $report $page 'themeId' @('other','LeafVein',1)
Assert-Required $report $page 'mediaType' @('video','Image',1)
Assert-Required $report $page 'revision' @('','0123456789abcdef0124',1)
Assert-Required $report $page 'expectedRevision' @('','0123456789ABCDEF0123',1)
Assert-Required $report $page 'readiness' @('ready',1,$true)
foreach($key in 'windowPass','structurePass','viewportPass','documentPass'){
  Assert-Required $report $ready $key @($false,'true',1)
}
Assert-Render $report 0 'active' 'restored complete receipt'
foreach($revision in @('',$null,42,'wrong','ABCDEFGHIJKLMNOPQRSTUVWXYZ')){
  $page['revision']=$revision
  $page['expectedRevision']=$revision
  Assert-Render $report 0 $null 'matching revisions must be nonempty strings'
}

$report=$serializer.Deserialize($visible,$mapType)
$page=$report['targets'][0]['result']
$ready=$page['readiness']
$page['documentVisibility']='hidden'
$page['documentHidden']=$true
$ready['documentPass']=$false
Assert-Render $report 0 $null 'hidden without deferred visibility'
$ready['visibilityDeferred']=$true
Assert-Render $report 0 'active' 'verified deferred visibility'
Assert-Required $report $ready 'visibilityDeferred' @($false,'true',1)
foreach($key in 'windowPass','structurePass','viewportPass'){
  Assert-Required $report $ready $key @($false,'true',1)
}
$page['setupFailed']=$true
Assert-Render $report 0 'unsaved' 'deferred page with failed preferences'
$ready['viewportPass']=$false
Assert-Render $report 0 $null 'setup failure cannot confirm invalid viewport'
$report=$serializer.Deserialize($visible,$mapType)
$page=$report['targets'][0]['result']
$page['setupFailed']=$true
Assert-Render $report 0 'unsaved' 'visible page with failed preferences'
$page['readiness']['structurePass']=$false
Assert-Render $report 0 $null 'setup failure cannot confirm invalid structure'
'PASS native visible and deferred renderer receipts, revisions and setup failures'

$pendingText='{"mode":"verify","port":9437,"pending":"onboarding","targets":[]}'
$pending=$serializer.Deserialize($pendingText,$mapType)
Assert-Render $pending 2 'pending' 'onboarding with no targets'
Assert-Render $pending 0 $null 'onboarding without exit code 2'
Assert-Render $pending 1 $null 'other onboarding exit code'
Assert-Required $pending $pending 'pending' @('login','Onboarding',$true) 2
Assert-Required $pending $pending 'mode' @('watch',1) 2
Assert-Required $pending $pending 'port' @(9438,'9437') 2
Assert-Required $pending $pending 'targets' @('[]',42,$serializer.Deserialize('{}',$mapType)) 2
$pending['targets']=$report['targets']
Assert-Render $pending 2 $null 'onboarding with a target'
foreach($text in @('null','{}','{"mode":"verify","port":9437,"targets":[]}',
  '{"mode":"verify","port":9437,"targets":[null]}',
  '{"mode":"verify","port":9437,"targets":[42]}',
  '{"mode":"verify","port":9437,"targets":[{"targetId":"fixture","error":"unavailable"}]}',
  '{"mode":"verify","port":9437,"targets":[{"result":{}}]}',
  '{"mode":"verify","port":9437,"targets":[{"result":{"pass":true,"readiness":[]}}]}')){
  $invalid=$serializer.Deserialize($text,$mapType)
  Assert-Render $invalid 0 $null "incomplete receipt $text"
  Assert-Render $invalid 2 $null "unconfirmed receipt $text"
}
'PASS native onboarding and malformed receipts'

# 路径全为合成字符串，不创建或访问任何资料目录。
foreach($folder in 'C:\Temp\Leaf Render Test\English Folder\LeafVein\profile',
  'C:\Temp\临时 目录\叶脉 Test\LeafVein\profile'){
  $expected='--remote-debugging-address=127.0.0.1 --remote-debugging-port=9437 "--user-data-dir='+$folder+'"'
  Assert-Same $expected ($argumentsMethod.Invoke($null,[object[]]@($folder))) 'exact isolated arguments and quoting'
}
foreach($folder in 'C:\Temp\Leaf "Test\profile','C:\Temp\临时 目录\profile\'){
  Assert-Rejected $argumentsMethod @($folder) ([IO.IOException]) 'invalid quoted profile path'
}
'PASS native isolated profile arguments'

# DesktopHost.Setup 只将单独选择的开屏模式转换成共享偏好对象。
$id='0123456789abcdef0123456789abcdef'
Assert-Same $null ($setup.Invoke($null,[object[]]@($null,'Workspace',$false))) 'absent setup'
Assert-Same $null ($setup.Invoke($null,[object[]]@('','Isolated',$true))) 'empty setup'
foreach($voice in $false,$true){
  $suffix=if($voice){'t'}else{'e'}
  $edition=if($voice){'voice'}else{'effects'}
  $prefix=$id+'-'+$suffix+':'
  foreach($mode in 'Workspace','Isolated'){
    $scope=$mode.ToLowerInvariant()
    foreach($opening in 'off','trace','short','full'){
      $ticket=$prefix+'{"mode":"'+$opening+'"}'
      $wire=$setup.Invoke($null,[object[]]@($ticket,$mode,$voice))
      $request=$serializer.Deserialize($wire,$mapType)
      $label="$scope $edition $opening"
      Assert-Same 5 $request.Count "request fields $label"
      Assert-Same 1 $request['schema'] "schema $label"
      Assert-Same $id $request['id'] "receipt identity $label"
      Assert-Same 'setup' $request['kind'] "request kind $label"
      $destination=$request['target']
      $changes=$request['changes']
      if($destination -isnot $mapType -or $changes -isnot $mapType){throw "FAIL preference object shape $label"}
      Assert-Same 3 $destination.Count "target fields $label"
      Assert-Same 'codex' $destination['host'] "host $label"
      Assert-Same $scope $destination['scope'] "scope $label"
      Assert-Same $edition $destination['edition'] "edition $label"
      Assert-Same 1 $changes.Count "only explicit preference $label"
      Assert-Same $opening $changes['mode'] "opening mode $label"
    }
    foreach($fields in '{ "appearance":"dark" }','{ "mode":"off", "landing":"new" }'){
      $ticket=$prefix+$fields
      Assert-Same $ticket ($setup.Invoke($null,[object[]]@($ticket,$mode,$voice))) 'preserve original edition ticket and JSON'
    }
    Assert-Rejected $setup @(($prefix+'{"mode":"off"}'),$mode,(!$voice)) ([IO.InvalidDataException]) 'wrong edition'
  }
}
$effects=$id+'-e:'
foreach($bad in @('{"mode":"off"}',('x'+$effects+'{"mode":"off"}'),
  ($id.ToUpperInvariant()+'-e:{"mode":"off"}'),($id+'-x:{"mode":"off"}'),($effects+'{}'))){
  Assert-Rejected $setup @($bad,'Workspace',$false) ([IO.InvalidDataException]) 'invalid ticket or empty selection'
}
$validationErrors=[type[]]@([IO.InvalidDataException],[ArgumentException],[FormatException],[InvalidOperationException])
foreach($fields in '{"mode":"unknown"}','{"mode":true}','{"mode":null}'){
  Assert-Rejected $setup @(($effects+$fields),'Isolated',$false) $validationErrors 'invalid shared opening mode'
}
Assert-Rejected $setup @(($effects+'{"mode":"off"}'),'Other',$false) $validationErrors 'invalid shared scope'
'PASS native shared setup scope, edition, identity and legacy ticket boundaries'
