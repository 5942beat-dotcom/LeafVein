#Requires -Version 5.1
# Windows PowerShell 5.1 x64。仅加载发行程序集，所有外部操作均由同步合成回调代替。
param(
  [Parameter(Mandatory)][string]$Exe,
  [Parameter(Mandatory)][string]$Scratch
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version 2.0
if([IntPtr]::Size -ne 8 -or $PSVersionTable.PSEdition -ne 'Desktop'){
  throw '需要 Windows PowerShell 5.1 x64。'
}

function Assert-Setup([bool]$Condition,[string]$Label){
  if(!$Condition){throw "FAIL native setup $Label"}
}
function Resolve-LocalPath([string]$Path){
  $full=[IO.Path]::GetFullPath([IO.Path]::Combine($PWD.ProviderPath,$Path))
  $drive=[IO.Path]::GetPathRoot($full)
  if($drive.Length -ne 3 -or [IO.DriveInfo]::new($drive).DriveType -ne [IO.DriveType]::Fixed){
    throw '测试路径必须位于本机固定磁盘。'
  }
  $current=$drive
  foreach($part in $full.Substring($drive.Length).Split([IO.Path]::DirectorySeparatorChar)){
    if(!$part){continue}
    $current=[IO.Path]::Combine($current,$part)
    try{$attributes=[IO.File]::GetAttributes($current)}
    catch [IO.FileNotFoundException],[IO.DirectoryNotFoundException]{break}
    if($attributes -band [IO.FileAttributes]::ReparsePoint){throw '测试路径不能包含链接。'}
  }
  return $full
}

$exePath=Resolve-LocalPath $Exe
$scratchPath=Resolve-LocalPath $Scratch
Assert-Setup ([IO.File]::Exists($exePath) -and [IO.Path]::GetExtension($exePath) -ieq '.exe') 'launcher file'
Assert-Setup (![IO.File]::Exists($scratchPath)) 'scratch directory'
$assembly=[Reflection.Assembly]::LoadFile($exePath)
$storeType=$assembly.GetType('LeafVein.DesktopPreferences',$true)
$choiceType=$assembly.GetType('LeafVein.DesktopChoice',$true)
$hostType=$assembly.GetType('LeafVein.DesktopHost',$true)
$ctor=$storeType.GetConstructor([Reflection.BindingFlags]'Instance,NonPublic',$null,[type[]]@([string]),$null)
$coordinate=$hostType.GetMethod('Coordinate',[Reflection.BindingFlags]'Static,NonPublic')
Assert-Setup ($null -ne $ctor -and $null -ne $coordinate -and $coordinate.GetParameters().Length -eq 7) 'coordinator contract'
$promptType=$coordinate.GetParameters()[4].ParameterType

function New-Choice([string]$Mode,[string]$Meter,$Preferences=$null,[switch]$Shortcut,[switch]$SaveOnly){
  $choice=[Activator]::CreateInstance($choiceType)
  $values=@{Mode=$Mode;Meter=$Meter;Preferences=$Preferences;Shortcut=$Shortcut.IsPresent;OpenAfterSetup=(!$SaveOnly)}
  foreach($entry in $values.GetEnumerator()){
    if($null -eq $entry.Value){continue}
    $setter=$choiceType.GetProperty($entry.Key).GetSetMethod($true)
    # PS 5.1 的反射参数必须传入底层对象，尤其是来自管道的字符串。
    [void]$setter.Invoke($choice,[object[]]@($entry.Value.PSObject.BaseObject))
  }
  return $choice
}

function Invoke-Setup([string]$Path,[bool]$Voice,[string]$Reply,[string]$ExpectedCalls,
                      $Choice=$null,[switch]$Edit,[string]$ExpectedResult=$Reply,[string]$Failure){
  # 每次都重新读取隔离目录，避免用上一次调用的内存状态代替持久化结果。
  $store=$ctor.Invoke([object[]]@($Path.PSObject.BaseObject))
  $events=[Collections.Generic.List[string]]::new()
  $observed=@{Packet=$null}
  $idle=[Action]{$events.Add('idle')}
  $promptBody={
    param($allowed,$selected)
    $events.Add("prompt($selected,$allowed)")
    return $Choice
  }
  $prompt=[System.Management.Automation.LanguagePrimitives]::ConvertTo($promptBody,$promptType)
  $open=[Func[string,bool,string,string]]{
    param($selected,$allowed,$packet)
    $events.Add("open($selected,$allowed)")
    $observed.Packet=$packet
    return $Reply
  }
  $shortcut=[Action]{$events.Add('shortcut')}
  $parameters=[object[]]@($store,$Voice,$Edit.IsPresent,$idle,$prompt,$open,$shortcut)
  $result=$null
  $refused=$false
  try{$result=$coordinate.Invoke($null,$parameters)}catch{
    $cause=$_.Exception
    while($null -ne $cause -and $cause -isnot [IO.IOException]){$cause=$cause.InnerException}
    if(!$Failure -or $null -eq $cause -or $cause.Message -cnotmatch $Failure){throw}
    $refused=$true
  }
  $actualCalls=$events -join ' '
  Assert-Setup ($actualCalls -ceq $ExpectedCalls) "$Reply expected [$ExpectedCalls], got [$actualCalls]"
  if($Failure){
    Assert-Setup $refused "$Reply must refuse with $Failure"
  }else{
    Assert-Setup ($result -ceq $ExpectedResult) "$Reply expected result [$ExpectedResult], got [$result]"
  }
  return $observed.Packet
}

function Assert-Fields($Value,[string[]]$Expected){
  $names=@(foreach($property in $Value.PSObject.Properties){$property.Name})
  Assert-Setup ($names.Count -eq $Expected.Count) "unexpected fields [$($names -join ',')]"
  foreach($name in $Expected){Assert-Setup ($names -ccontains $name) "missing field $name"}
}
function Get-ReceiptId([string]$Packet,[string]$Mode,[bool]$Voice){
  Assert-Setup ($Packet -cmatch '^\s*\{') "$Mode setup object"
  $request=ConvertFrom-Json -InputObject $Packet
  Assert-Fields $request @('schema','id','kind','target','changes')
  Assert-Fields $request.target @('host','scope','edition')
  Assert-Fields $request.changes @('mode')
  $edition=if($Voice){'voice'}else{'effects'}
  Assert-Setup (($request.schema -is [int] -or $request.schema -is [long]) -and $request.schema -eq 1 -and
    $request.kind -ceq 'setup' -and $request.id -is [string] -and $request.id -cmatch '\A[a-f0-9]{32}\z') 'schema 1 setup identity'
  Assert-Setup ($request.target.host -ceq 'codex' -and $request.target.scope -ceq $Mode.ToLowerInvariant() -and
    $request.target.edition -ceq $edition) "$Mode $edition target"
  Assert-Setup ($request.changes.mode -is [string] -and $request.changes.mode -ceq 'full') 'only the selected display mode is sent'
  return $request.id
}
function Assert-Saved([string]$Path,[string]$Mode,[string]$Meter){
  Assert-Setup ([IO.File]::ReadAllText([IO.Path]::Combine($Path,'launch-mode-v1.txt')) -ceq $Mode -and
    [IO.File]::ReadAllText([IO.Path]::Combine($Path,'consent-v1.txt')) -ceq $Meter) "saved $Mode consent $Meter"
}

$sandbox=[IO.Path]::Combine($scratchPath,('native-setup-'+[guid]::NewGuid().ToString('N')))
if([IO.Directory]::Exists($sandbox) -or [IO.File]::Exists($sandbox)){throw '测试目录已存在。'}
[void][IO.Directory]::CreateDirectory($sandbox)
try{
  $fullChoice='{"mode":"full"}'
  $firstCalls='idle prompt(Workspace,False) idle'
  $box=[IO.Path]::Combine($sandbox,'cancel')
  $null=Invoke-Setup $box $false 'active' 'idle prompt(Workspace,False)' -ExpectedResult 'cancelled'
  Assert-Setup (![IO.Directory]::Exists($box)) 'cancellation leaves no preferences or receipt'

  foreach($mode in 'Workspace','Isolated'){
    foreach($voice in $false,$true){
      $tag=if($voice){'t'}else{'e'}
      $box=[IO.Path]::Combine($sandbox,"$mode-$tag")
      $pending=[IO.Path]::Combine($box,"setup-pending-v1-$mode-$tag.txt")
      $openOnly="open($mode,False)"
      $choice=New-Choice $mode 'Off' $fullChoice
      $packet=Invoke-Setup $box $voice 'pending' "$firstCalls $openOnly" -Choice $choice
      $id=Get-ReceiptId $packet $mode $voice
      $ticket=$id+'-'+$tag+':'+$fullChoice
      Assert-Saved $box $mode 'Off'
      Assert-Setup ([IO.File]::ReadAllText($pending) -ceq $ticket -and [IO.Directory]::GetFiles($box).Length -eq 3) 'scoped pending receipt and no extra files'

      $other=Invoke-Setup $box (!$voice) 'active' $openOnly
      Assert-Setup ($null -eq $other -and [IO.File]::ReadAllText($pending) -ceq $ticket) 'another edition cannot consume the pending choice'
      $retry=Invoke-Setup $box $voice 'pending' $openOnly
      Assert-Setup ((Get-ReceiptId $retry $mode $voice) -ceq $id -and [IO.File]::ReadAllText($pending) -ceq $ticket) 'interrupted login retains the same identity'

      # 回调先收到候选请求，随后才报告已有窗口。复用不能消费或替换待处理回执。
      foreach($state in 'waiting','reused'){
        $null=Invoke-Setup $box $voice $state $openOnly
        Assert-Setup ([IO.File]::ReadAllText($pending) -ceq $ticket) "$state preserves the pending receipt"
        Assert-Saved $box $mode 'Off'
      }
      $active=Invoke-Setup $box $voice 'active' $openOnly
      Assert-Setup ((Get-ReceiptId $active $mode $voice) -ceq $id) 'login completion uses the original receipt'
      Assert-Setup ([IO.File]::ReadAllBytes($pending).Length -eq 0) 'active consumes the receipt'
      foreach($state in 'reused','active'){
        $again=Invoke-Setup $box $voice $state $openOnly
        Assert-Setup ($null -eq $again -and [IO.File]::ReadAllBytes($pending).Length -eq 0) "$state cannot replay a completed selection"
      }
      Assert-Saved $box $mode 'Off'
      $one=Invoke-Setup $box $voice 'pending' "idle prompt($mode,False) idle $openOnly" -Choice (New-Choice $mode 'Off' '{"mode":"off","appearance":"dark"}') -Edit
      $otherMode=if($mode -eq 'Workspace'){'Isolated'}else{'Workspace'}
      $null=Invoke-Setup $box $voice 'active' "idle prompt($mode,False) idle" -Choice (New-Choice $otherMode 'Off' -SaveOnly) -Edit -ExpectedResult 'settings'
      $two=Invoke-Setup $box $voice 'pending' "idle prompt($otherMode,False) idle $openOnly" -Choice (New-Choice $mode 'Off' '{"switchMotion":false}') -Edit
      Assert-Setup ($two.StartsWith('[')) 'a second login attempt must keep both explicit selections'
      $rows=ConvertFrom-Json -InputObject $two
      Assert-Setup ($rows.Count -eq 2 -and $rows[0] -ceq $one -and $rows[1] -ceq [IO.File]::ReadAllText($pending) -and $rows[1].Substring(35) -ceq '{"switchMotion":false}') 'ordered selections and compatible latest receipt'
      $null=Invoke-Setup $box $voice 'reused' "idle prompt($mode,False) idle $openOnly" -Choice (New-Choice $mode 'Off' '{"timer":true}') -Edit
      Assert-Setup ((Invoke-Setup $box $voice 'active' $openOnly) -ceq $two) 'reused window cannot alter the accumulated request'
      Assert-Setup ($null -eq (Invoke-Setup $box $voice 'active' $openOnly)) 'successful login consumes all pending selections'
      Assert-Saved $box $mode 'Off'
      "PASS native setup $mode $tag"
    }
  }

  # The login screen can precede any renderer. A later confirmed choice must
  # also retire the shared fields in the other desktop queue in this case.
  foreach($mode in 'Workspace','Isolated'){
    $box=[IO.Path]::Combine($sandbox,"early-$mode")
    $call="open($mode,False)"
    $editCalls="idle prompt($mode,False) idle $call"
    $old=[IO.Path]::Combine($box,"setup-pending-v1-$mode-t.txt")
    $a=Invoke-Setup $box $true 'pending' "$firstCalls $call" -Choice (New-Choice $mode 'Off' '{"mode":"full","sound":true,"volume":32,"voice":"zh"}')
    $null=Invoke-Setup $box $true 'pending' $editCalls -Choice (New-Choice $mode 'Off' '{"appearance":"dark","rest":true}') -Edit
    $before=[IO.File]::ReadAllText($old)
    $quiet=New-Choice $mode 'Off' '{"mode":"full","sound":false,"appearance":"light"}'
    $null=Invoke-Setup $box $false 'reused' $editCalls -Choice $quiet -Edit
    Assert-Setup ([IO.File]::ReadAllText($old) -ceq $before) 'a reused window does not supersede queued settings'
    $null=Invoke-Setup $box $false 'active' $editCalls -Choice $quiet -Edit
    $resumed=Invoke-Setup $box $true 'active' $call
    $left=ConvertFrom-Json -InputObject $resumed
    Assert-Setup ($left.Count -eq 2 -and $left[0] -ceq ($a.Substring(0,35)+'{"voice":"zh"}') -and
        $left[1] -ceq ($before.Substring(0,35)+'{"rest":true}')) 'later mute keeps original ids and private choices only'
    $null=Invoke-Setup $box $true 'pending' $editCalls -Choice (New-Choice $mode 'Off' '{"sound":true,"volume":40}') -Edit
    $null=Invoke-Setup $box $false 'pending' $editCalls -Choice (New-Choice $mode 'Off' '{"sound":false}') -Edit
    Assert-Setup ($null -eq (Invoke-Setup $box $true 'active' $call)) 'a superseded sound-only request is fully removed'
    $resume=Invoke-Setup $box $false 'active' $call
    Assert-Setup ($resume.Substring(35) -ceq '{"sound":false}') 'other edition retains its own pending mute'
    "PASS cross-edition queue before renderer $mode"
  }

  # 未验证的状态不能发布新的授权、回执或快捷方式。
  $box=[IO.Path]::Combine($sandbox,'unverified')
  $choice=New-Choice 'Isolated' 'On' $fullChoice -Shortcut
  foreach($state in 'unverified','Active','active '){
    $null=Invoke-Setup $box $false $state "$firstCalls open(Isolated,True)" -Choice $choice -Failure '^未确认'
    Assert-Setup (![IO.Directory]::Exists($box)) "$state leaves the first-run store untouched"
  }
  $packet=Invoke-Setup $box $false 'active' "$firstCalls open(Isolated,True) shortcut" -Choice (New-Choice 'Isolated' 'On' -Shortcut)
  Assert-Setup ($null -eq $packet) 'explicit consent and shortcut alone produce no display request'
  Assert-Saved $box 'Isolated' 'On'

  # 工作区已就绪但偏好未保存，独立报告状态，保留选择且不创建快捷方式。
  $box=[IO.Path]::Combine($sandbox,'recovery')
  $pending=[IO.Path]::Combine($box,'setup-pending-v1-Workspace-e.txt')
  $choice=New-Choice 'Workspace' 'Off' $fullChoice -Shortcut
  $packet=Invoke-Setup $box $false 'unsaved' "$firstCalls open(Workspace,False)" -Choice $choice
  $id=Get-ReceiptId $packet 'Workspace' $false
  $ticket=$id+'-e:'+$fullChoice
  Assert-Saved $box 'Workspace' 'Off'
  Assert-Setup ([IO.File]::ReadAllText($pending) -ceq $ticket) 'unsaved retains the exact request'

  # 锁住最后发布的授权文件，验证模式和新回执一起回滚。
  $consent=[IO.Path]::Combine($box,'consent-v1.txt')
  $lock=[IO.File]::Open($consent,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::Read)
  try{
    $change=New-Choice 'Isolated' 'On' $fullChoice
    $null=Invoke-Setup $box $false 'pending' "$firstCalls open(Isolated,True)" -Choice $change -Edit -Failure '^LV-SETTINGS'
  }finally{$lock.Dispose()}
  Assert-Saved $box 'Workspace' 'Off'
  Assert-Setup ([IO.File]::ReadAllText($pending) -ceq $ticket -and [IO.Directory]::GetFileSystemEntries($box).Length -eq 3) 'failed save rolls back the new receipt and removes staging files'

  $null=Invoke-Setup $box $false 'active' $firstCalls -Choice (New-Choice 'Isolated' 'On' -SaveOnly) -Edit -ExpectedResult 'settings'
  Assert-Saved $box 'Isolated' 'On'
  $other=Invoke-Setup $box $false 'active' 'open(Isolated,True)'
  Assert-Setup ($null -eq $other -and [IO.File]::ReadAllText($pending) -ceq $ticket) 'save-only settings and another mode leave the original receipt intact'
  $null=Invoke-Setup $box $false 'active' 'idle prompt(Isolated,True) idle' -Choice (New-Choice 'Workspace' 'Off' -SaveOnly) -Edit -ExpectedResult 'settings'
  Assert-Saved $box 'Workspace' 'Off'
  $retry=Invoke-Setup $box $false 'active' 'open(Workspace,False)'
  Assert-Setup ((Get-ReceiptId $retry 'Workspace' $false) -ceq $id -and [IO.File]::ReadAllBytes($pending).Length -eq 0) 'unsaved retry consumes the original receipt after recovery'
  'PASS native setup cancellation, consent, verified states, save-only settings and recovery'
}finally{
  if([IO.Directory]::Exists($sandbox)){
    if((Resolve-LocalPath $sandbox) -cne $sandbox -or [IO.Path]::GetDirectoryName($sandbox) -cne $scratchPath -or
       [IO.Path]::GetFileName($sandbox) -cnotmatch '^native-setup-[a-f0-9]{32}$'){throw 'Unexpected scratch path'}
    [IO.Directory]::Delete($sandbox,$true)
  }
}
