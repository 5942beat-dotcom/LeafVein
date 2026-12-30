# Windows PowerShell 5.1. Reflect over the isolated launcher without invoking Download.
param([Parameter(Mandatory)][string]$Root,[string]$Proof)
$ErrorActionPreference='Stop'
$assembly=[Reflection.Assembly]::LoadFile((Get-Item -LiteralPath (Join-Path $Root 'LeafVein.exe')).FullName)
$type=$assembly.GetType('LeafVein.UpdateTransfer',$true)
$flags=[Reflection.BindingFlags]'NonPublic,Static'
$download=$type.GetMethod('Download',$flags,$null,[type[]]@([string],[string],[IO.Stream],[long],[Threading.CancellationToken],[Action[long]]),$null)
$copy=$type.GetMethod('Copy',$flags,$null,[type[]]@([IO.Stream],[IO.Stream],[long],[Threading.CancellationToken],[Action[long]]),$null)
$allowed=$type.GetMethod('Allowed',$flags,$null,[type[]]@([Uri]),$null)
$assetUri=$type.GetMethod('AssetUri',$flags)
$redirect=$type.GetMethod('Redirect',$flags)

function Assert-Transfer($condition,[string]$message){
  if(!$condition){throw "Update transfer failed: $message"}
}
function Invoke-TransferMethod([Reflection.MethodInfo]$method,[object[]]$values){
  for($i=0;$i -lt $values.Length;$i++){
    if($null -ne $values[$i]){$values[$i]=$values[$i].PSObject.BaseObject}
  }
  $method.Invoke($null,$values)
}
function Assert-TransferFailure([type]$expected,[scriptblock]$operation,[string]$message){
  $failure=$null
  try{$null=& $operation}catch{$failure=$_.Exception.GetBaseException()}
  Assert-Transfer ($expected.IsInstanceOfType($failure)) $message
}
function Invoke-TransferCopy([IO.Stream]$source,[IO.Stream]$target,[long]$limit,[Threading.CancellationToken]$cancel,[Action[long]]$progress){
  Invoke-TransferMethod $copy @($source,$target,$limit,$cancel,$progress)
}

Assert-Transfer ($type.IsNotPublic -and $type.IsAbstract -and $type.IsSealed) 'internal static type'
foreach($method in $download,$copy){
  Assert-Transfer ($null -ne $method -and $method.IsAssembly -and $method.ReturnType -eq [void]) 'transfer signature'
}
Assert-Transfer ($null -ne $allowed -and $allowed.IsAssembly -and $allowed.ReturnType -eq [bool]) 'URI predicate signature'

$base='https://github.com/5942beat-dotcom/LeafVein/releases/'
$latest=Invoke-TransferMethod $assetUri @('latest','LeafVein.updates')
Assert-Transfer ($latest.AbsoluteUri -ceq ($base+'latest/download/LeafVein.updates')) 'latest manifest URI'
foreach($asset in 'LeafVein.updates.sig','LeafVein-0.5.1-win-x64.exe','LeafVein-0.5.1-win-x64.zip','LeafVein-0.5.1-Voice-win-x64.exe','LeafVein-0.5.1-Voice-win-x64.zip'){
  $uri=Invoke-TransferMethod $assetUri @('v0.5.1',$asset)
  Assert-Transfer ($uri.AbsoluteUri -ceq ($base+'download/v0.5.1/'+$asset)) 'tagged asset URI'
}
foreach($release in $null,'','Latest','0.5.1','v0.5','v0.5.1.0','v00.5.1','v0.05.1','v0.5.01','v0.5.1-rc.1','v0.5.1+build','v0.5.1/..','v０.5.1',"v0.5.1`n"){
  Assert-TransferFailure ([IO.InvalidDataException]) {Invoke-TransferMethod $assetUri @($release,'LeafVein.updates')} 'invalid release'
}
foreach($asset in $null,'','leafvein.updates','LeafVein.updates?x','../LeafVein.updates','LeafVein.updates.sig/extra','LeafVein-v0.5.1-win-x64.exe','LeafVein-00.5.1-win-x64.zip','LeafVein-0.5.1-beta-win-x64.exe','LeafVein-0.5.1-JP-win-x64.exe','LeafVein-0.5.1-win-arm64.exe','LeafVein-0.5.1-win-x64.EXE',"LeafVein.updates`n"){
  Assert-TransferFailure ([IO.InvalidDataException]) {Invoke-TransferMethod $assetUri @('latest',$asset)} 'invalid asset'
}
'PASS fixed release and asset names'

foreach($address in $latest.AbsoluteUri,'https://GITHUB.COM:443/','https://release-assets.githubusercontent.com/example?sig=synthetic','https://objects.githubusercontent.com/example'){
  Assert-Transfer (Invoke-TransferMethod $allowed @([Uri]$address)) 'trusted HTTPS authority'
}
foreach($address in 'http://github.com/','https://github.com:444/','https://account@github.com/','https://@github.com/','https://github.com@example.org/','https://github.com.example.org/','https://sub.github.com/','https://github.com./','https://raw.githubusercontent.com/','https://release-assets.githubusercontent.com.example.org/','https://objects.githubusercontent.com:8443/','https://github.com/#fragment','https://127.0.0.1/'){
  Assert-Transfer (!(Invoke-TransferMethod $allowed @([Uri]$address))) 'untrusted authority or fragment'
}
Assert-Transfer (!(Invoke-TransferMethod $allowed @($null))) 'null URI'
Assert-Transfer (!(Invoke-TransferMethod $allowed @([Uri]::new('/relative',[UriKind]::Relative)))) 'relative URI'
$tagged=Invoke-TransferMethod $redirect @($latest,'/5942beat-dotcom/LeafVein/releases/download/v0.5.1/LeafVein.updates','LeafVein.updates')
Assert-Transfer ($tagged.AbsoluteUri -ceq ($base+'download/v0.5.1/LeafVein.updates')) 'relative latest redirect'
$signed='https://release-assets.githubusercontent.com/example?sig=synthetic%2Bvalue'
$resource=Invoke-TransferMethod $redirect @($tagged,$signed,'LeafVein.updates')
Assert-Transfer ($resource.AbsoluteUri -ceq $signed) 'signed resource query preserved'
foreach($location in $null,'','//example.org/file','http://objects.githubusercontent.com/file','https://account@github.com/file','https://github.com/another/repository/releases/download/v0.5.1/LeafVein.updates',($base+'download/v0.5.1/LeafVein.updates.sig'),($base+'download/v0.5.1-rc/LeafVein.updates')){
  Assert-TransferFailure ([IO.InvalidDataException]) {Invoke-TransferMethod $redirect @($latest,$location,'LeafVein.updates')} 'unsafe redirect'
}
Assert-TransferFailure ([IO.InvalidDataException]) {Invoke-TransferMethod $redirect @($tagged,($base+'download/v0.5.2/LeafVein.updates'),'LeafVein.updates')} 'pinned release changed'
'PASS HTTPS allowlist and redirect boundaries'

$none=[Threading.CancellationToken]::None
$data=[byte[]]::new(150003)
$data[0]=1
$data[65536]=128
$data[$data.Length-1]=255
$source=[IO.MemoryStream]::new($data,$false)
$target=[IO.MemoryStream]::new()
$reports=[Collections.Generic.List[long]]::new()
$report=[Action[long]]{param([long]$total) $reports.Add($total)}
Invoke-TransferCopy $source $target $data.LongLength $none $report
Assert-Transfer ([Convert]::ToBase64String($target.ToArray()) -ceq [Convert]::ToBase64String($data)) 'exact-limit byte content'
$previous=0L
foreach($total in $reports){
  Assert-Transfer ($total -gt $previous -and $total -le $data.LongLength) 'cumulative progress'
  $previous=$total
}
Assert-Transfer ($reports.Count -gt 1 -and $previous -eq $data.LongLength) 'final progress'
Assert-Transfer ($source.CanRead -and $target.CanWrite) 'caller retains both streams'
$target.WriteByte(7)
Assert-Transfer ($target.Length -eq $data.LongLength+1) 'output remains writable'

$empty=[IO.MemoryStream]::new()
$target=[IO.MemoryStream]::new()
Invoke-TransferCopy $empty $target 0 $none $null
Assert-Transfer ($target.Length -eq 0 -and $target.CanWrite) 'empty stream at zero limit'
$source.Position=0
Invoke-TransferCopy $source $target ([long]::MaxValue) $none $null
Assert-Transfer ($target.Length -eq $data.LongLength) 'large limit without overflow'
$source.Position=0
Assert-TransferFailure ([ArgumentException]) {Invoke-TransferCopy $source $target 10 $none $null} 'nonempty destination'
$readOnly=[IO.MemoryStream]::new([byte[]]@(),$false)
Assert-TransferFailure ([ArgumentException]) {Invoke-TransferCopy $source $readOnly 10 $none $null} 'read-only destination'
$target=[IO.MemoryStream]::new()
Assert-TransferFailure ([ArgumentOutOfRangeException]) {Invoke-TransferCopy $source $target -1 $none $null} 'negative limit'
Assert-Transfer ($source.Position -eq 0 -and $target.Length -eq 0) 'invalid boundary before I/O'
$reports.Clear()
$limit=$data.LongLength-1
Assert-TransferFailure ([IO.InvalidDataException]) {Invoke-TransferCopy $source $target $limit $none $report} 'one byte over limit'
Assert-Transfer ($target.Length -eq $limit -and $reports[$reports.Count-1] -eq $limit -and $target.CanWrite) 'excess byte never written or reported'
$source.Position=0
$target=[IO.MemoryStream]::new()
Assert-TransferFailure ([IO.InvalidDataException]) {Invoke-TransferCopy $source $target 0 $none $null} 'nonempty input at zero limit'
Assert-Transfer ($target.Length -eq 0) 'zero limit output'
'PASS bounded synchronous copy and stream ownership'

$cts=[Threading.CancellationTokenSource]::new()
try{
  $source.Position=0
  $target=[IO.MemoryStream]::new()
  $stop=[Action[long]]{param([long]$total) $cts.Cancel()}
  Assert-TransferFailure ([OperationCanceledException]) {Invoke-TransferCopy $source $target $data.LongLength $cts.Token $stop} 'cancel during copy'
  Assert-Transfer ($target.Length -gt 0 -and $target.Length -lt $data.LongLength -and $target.CanWrite) 'partial output remains owned by caller'
  $source.Position=0
  $target=[IO.MemoryStream]::new()
  Assert-TransferFailure ([OperationCanceledException]) {Invoke-TransferCopy $source $target $data.LongLength $cts.Token $null} 'pre-cancelled copy'
  Assert-Transfer ($source.Position -eq 0 -and $target.Length -eq 0 -and $target.CanWrite) 'cancel before I/O'
}finally{$cts.Dispose()}
'PASS cancellation before and during copy'
