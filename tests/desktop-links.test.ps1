#Requires -Version 5.1
# Windows PowerShell 5.1 x64 STA. Load the packaged assembly without invoking Main.
# All shortcut operations use explicit synthetic folders beneath a fresh Proof directory.
param(
  [Parameter(Mandatory)][string]$Root,
  [Parameter(Mandatory)][string]$Proof
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version 2.0
if($PSVersionTable.PSEdition -ne 'Desktop' -or [IntPtr]::Size -ne 8 -or
   [Threading.Thread]::CurrentThread.GetApartmentState() -ne [Threading.ApartmentState]::STA){
  throw 'Windows PowerShell 5.1 x64 STA is required.'
}

function Assert-Links([bool]$Condition,[string]$Message){
  if(!$Condition){throw "FAIL desktop links - $Message"}
}
function Resolve-LocalPath([string]$Path){
  if($Path -notmatch '\A[A-Za-z]:[\\/][^:*?]*\z'){throw 'An absolute local path is required.'}
  $full=[IO.Path]::GetFullPath($Path)
  $drive=[IO.Path]::GetPathRoot($full)
  if([IO.DriveInfo]::new($drive).DriveType -ne [IO.DriveType]::Fixed){throw 'A local fixed volume is required.'}
  $current=$drive
  foreach($part in $full.Substring($drive.Length).Split([IO.Path]::DirectorySeparatorChar)){
    if(!$part){continue}
    $current=[IO.Path]::Combine($current,$part)
    try{$attributes=[IO.File]::GetAttributes($current)}
    catch [IO.FileNotFoundException],[IO.DirectoryNotFoundException]{break}
    if($attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Reparse points are not allowed.'}
  }
  return $full
}

$base=(Resolve-LocalPath ([IO.Path]::Combine($PWD.ProviderPath,$Root))).TrimEnd('\')
$Proof=(Resolve-LocalPath $Proof).TrimEnd('\')
if($Proof.Length -lt 3 -or ($Proof+'\').StartsWith($base+'\',[StringComparison]::OrdinalIgnoreCase) -or
   [IO.Directory]::Exists($Proof) -or [IO.File]::Exists($Proof)){
  throw 'Proof must be a new directory outside the extracted package.'
}
$exe=Resolve-LocalPath "$base\LeafVein.exe"
Assert-Links ([IO.File]::Exists($exe)) 'missing packaged LeafVein.exe'
$assembly=[Reflection.Assembly]::LoadFile($exe)
$api=$assembly.GetType('LeafVein.DesktopShortcut',$true)
$static=[Reflection.BindingFlags]'NonPublic,Static'
$instance=[Reflection.BindingFlags]'NonPublic,Instance'
Assert-Links ($api.IsNotPublic -and $api.IsAbstract -and $api.IsSealed) 'internal static DesktopShortcut contract'
$choiceType=$api.GetNestedType('Choice',[Reflection.BindingFlags]::NonPublic)
Assert-Links ($choiceType -and $choiceType.IsClass -and $choiceType.IsNestedAssembly -and $choiceType.IsSealed) 'internal sealed Choice contract'
$choicesMethod=$api.GetMethod('Choices',$static,$null,[type[]]@([string],[string],[string],[string],[string],[string]),$null)
Assert-Links ($choicesMethod -and $choicesMethod.IsAssembly -and $choicesMethod.ReturnType -eq $choiceType.MakeArrayType() -and
  ($choicesMethod.GetParameters().ParameterType.FullName -join ',') -ceq ((@('System.String')*6) -join ',')) 'Choices contract'
$changeMethod=$api.GetMethod('Change',$static,$null,[type[]]@($choiceType,[string]),$null)
Assert-Links ($changeMethod -and $changeMethod.IsAssembly -and $changeMethod.ReturnType -eq [void] -and
  $changeMethod.GetParameters()[0].ParameterType -eq $choiceType -and
  $changeMethod.GetParameters()[1].ParameterType -eq [string]) 'Change contract'
$fields=@{}
foreach($name in 'Key','Link','Action','Detail','Target'){
  $field=$choiceType.GetField($name,$instance)
  Assert-Links ($field -and $field.IsAssembly -and $field.IsInitOnly -and $field.FieldType -eq [string]) "Choice.$name contract"
  $fields[$name]=$field
}

$null=New-Item -ItemType Directory -Path $Proof -ErrorAction Stop
$package="$Proof\叶脉 测试包"
$client="$Proof\current client\app\ChatGPT.exe"
$oldClient="$Proof\old client\app\ChatGPT.exe"
$otherClient="$Proof\unrelated client\app\ChatGPT.exe"
foreach($file in "$package\Start.cmd","$package\LeafVein.exe",$client,$oldClient,$otherClient){
  [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($file))
  [IO.File]::WriteAllText($file,'Inert synthetic fixture only')
}
$description='LeafVein · 叶脉主题'
$dedicated='Desktop-LeafVein'
$ordinary='Desktop-ChatGPT','Desktop-Codex','Programs-ChatGPT','Programs-Codex'
$allowed=$ordinary+@($dedicated)

function New-LinkCase([string]$Name){
  $dir="$Proof\$Name"
  $context=@{
    Desktop="$dir\Desktop"; Programs="$dir\Programs"; Startup="$dir\Programs\Startup"
    Data="$dir\LeafVein"; Store="$dir\LeafVein\shortcuts-v1"; Slots=@{}
  }
  foreach($folder in $context.Desktop,$context.Startup,$context.Data){[void][IO.Directory]::CreateDirectory($folder)}
  foreach($key in $allowed){
    $area,$title=$key.Split('-')
    if($key -ceq $dedicated){$title='ChatGPT · 叶脉'}
    $context.Slots[$key]=@{
      Key=$key; Link="$($context[$area])\$title.lnk"; Record="$($context.Store)\$key.json"
    }
  }
  return $context
}
function Get-FileImage([string]$Path){
  [Convert]::ToBase64String([IO.File]::ReadAllBytes($Path))
}
function Get-FixtureHash([string]$Path){
  (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
}
function Get-LinkState($Context){
  $state=@{}
  foreach($folder in $Context.Desktop,$Context.Programs,$Context.Startup,$Context.Data,$Context.Store){
    if(![IO.Directory]::Exists($folder)){continue}
    foreach($path in [IO.Directory]::GetFiles($folder)){$state[$path]=Get-FileImage $path}
  }
  return $state
}
function Assert-LinkState($Context,$Expected){
  $actual=Get-LinkState $Context
  Assert-Links ($actual.Count -eq $Expected.Count) "unexpected files or staging residue under $($Context.Data)"
  foreach($path in $Expected.Keys){
    Assert-Links ($actual.ContainsKey($path) -and $actual[$path] -ceq $Expected[$path]) "missing or changed bytes at $path"
  }
}
function Write-FixtureLink([string]$Path,[string]$Target,[string]$Label,[string]$Arguments=''){
  $link=$shell.CreateShortcut($Path)
  try{
    $link.TargetPath=$Target
    $link.Arguments=$Arguments
    $link.WorkingDirectory=[IO.Path]::GetDirectoryName($Target)
    $link.WindowStyle=7
    $link.IconLocation="$Target,0"
    $link.Description=$Label
    $link.Save()
  }finally{[void][Runtime.InteropServices.Marshal]::ReleaseComObject($link)}
}
function Read-FixtureLink([string]$Path){
  Assert-Links ([IO.File]::Exists($Path)) "missing shortcut $Path"
  $link=$shell.CreateShortcut($Path)
  try{
    return @{
      Target=$link.TargetPath; Arguments=$link.Arguments; Work=$link.WorkingDirectory
      Style=$link.WindowStyle; Icon=$link.IconLocation; Description=$link.Description
    }
  }finally{[void][Runtime.InteropServices.Marshal]::ReleaseComObject($link)}
}
function Invoke-LinkChange($Row,$ConfirmedClient=$null){
  # Keep null distinct from an empty string at the reflection boundary.
  $parameters=[object[]]::new(2)
  $parameters[0]=$Row.PSObject.BaseObject
  if($null -ne $ConfirmedClient){$parameters[1]=$ConfirmedClient.PSObject.BaseObject}
  $changeMethod.Invoke($null,$parameters)
}
function Assert-ChangeRefused($Context,$Row,[string]$Message,$ConfirmedClient=$null){
  $before=Get-LinkState $Context
  $refused=$false
  try{Invoke-LinkChange $Row $ConfirmedClient}
  catch{
    $cause=$_.Exception.GetBaseException()
    if($cause -isnot [IO.IOException] -and $cause -isnot [IO.InvalidDataException] -and
       $cause -isnot [InvalidOperationException] -and $cause -isnot [ArgumentException]){throw}
    $refused=$true
  }
  Assert-Links $refused $Message
  Assert-LinkState $Context $before
}
function Get-LinkChoices($Context,[hashtable]$Expected,[string]$Verified=$client){
  $before=Get-LinkState $Context
  $hadStore=[IO.Directory]::Exists($Context.Store)
  $parameters=[object[]]@($package.PSObject.BaseObject,$Context.Data.PSObject.BaseObject,
    $Verified.PSObject.BaseObject,$Context.Desktop.PSObject.BaseObject,
    $Context.Programs.PSObject.BaseObject,$Context.Startup.PSObject.BaseObject)
  $rows=$choicesMethod.Invoke($null,$parameters)
  Assert-Links ($null -ne $rows) 'Choices returned null'
  Assert-LinkState $Context $before
  Assert-Links ([IO.Directory]::Exists($Context.Store) -eq $hadStore) 'inspection changed the record directory'
  $seen=@{}
  $found=@{}
  foreach($row in $rows){
    Assert-Links ($null -ne $row) 'null Choice'
    $key=$fields.Key.GetValue($row)
    $action=$fields.Action.GetValue($row)
    $path=$fields.Link.GetValue($row)
    Assert-Links ($allowed -ccontains $key -and !$seen.ContainsKey($key)) "unexpected or duplicate slot $key"
    $seen[$key]=$true
    $slot=$Context.Slots[$key]
    if($action -cne 'Blocked' -or $path){Assert-Links ($path -ieq $slot.Link) "$key fixed link path"}
    if($action -ceq 'Blocked'){
      if([IO.File]::Exists($slot.Link) -or [IO.File]::Exists($slot.Record)){
        Assert-ChangeRefused $Context $row "$key blocked selection must not commit"
      }
      continue
    }
    Assert-Links ($Expected.ContainsKey($key) -and $action -ceq $Expected[$key]) "unexpected $key action $action"
    $found[$key]=$row
  }
  Assert-Links ($found.Count -eq $Expected.Count) "expected [$($Expected.Keys -join ',')], actionable [$($found.Keys -join ',')]"
  return $found
}
function Install-FixtureSlot($Context,$Slot,$Row,[string]$Verified=$client){
  $before=Get-LinkState $Context
  $original=$originalDigest=''
  if($Slot.Key -cne $dedicated){
    $original=$before[$Slot.Link]
    $originalDigest=Get-FixtureHash $Slot.Link
  }
  Invoke-LinkChange $Row
  $link=Read-FixtureLink $Slot.Link
  Assert-Links ($link.Target -ieq "$package\LeafVein.exe" -and !$link.Arguments -and
    $link.Work -ieq $package -and $link.Style -eq 1 -and $link.Description -ceq $description -and
    $link.Icon -match ('\A'+[regex]::Escape($Verified)+',\s*0\z')) "$($Slot.Key) managed shortcut properties"
  $saved=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($Slot.Record))
  Assert-Links ($saved.Version -eq 1 -and $saved.Path -ieq $Slot.Link -and
    $saved.Launcher -ieq "$package\Start.cmd" -and $saved.Digest -ceq (Get-FixtureHash $Slot.Link)) "$($Slot.Key) v1 ownership and digest"
  Assert-Links ($saved.Original -ceq $original -and $saved.OriginalDigest -ceq $originalDigest) "$($Slot.Key) exact original backup"
  $before[$Slot.Link]=Get-FileImage $Slot.Link
  $before[$Slot.Record]=Get-FileImage $Slot.Record
  Assert-LinkState $Context $before
}

$shell=New-Object -ComObject WScript.Shell
try{
  $ctx=New-LinkCase 'roundtrip'
  Write-FixtureLink "$($ctx.Startup)\ChatGPT.lnk" $client 'Startup sentinel'
  Write-FixtureLink "$($ctx.Desktop)\Other.lnk" $client 'Unsupported name'
  $before=Get-LinkState $ctx
  $expected=@{'Desktop-LeafVein'='Create'}
  $rows=Get-LinkChoices $ctx $expected
  $slot=$ctx.Slots[$dedicated]
  $create=$rows[$dedicated]
  Install-FixtureSlot $ctx $slot $create
  Assert-ChangeRefused $ctx $create 'stale Create must not overwrite the dedicated entry'
  $rows=Get-LinkChoices $ctx @{'Desktop-LeafVein'='Remove'}
  Invoke-LinkChange $rows[$dedicated]
  Assert-LinkState $ctx $before
  [void](Get-LinkChoices $ctx $expected)
  'PASS dedicated Create and Remove, read-only inspection and fixed slot boundaries'

  foreach($key in $ordinary){
    Write-FixtureLink ($ctx.Slots[$key].Link) $client "Original $key"
    $expected[$key]='Replace'
  }
  $before=Get-LinkState $ctx
  $rows=Get-LinkChoices $ctx $expected
  foreach($key in $ordinary){
    Install-FixtureSlot $ctx $ctx.Slots[$key] $rows[$key]
    $expected[$key]='Restore'
    $rows=Get-LinkChoices $ctx $expected
  }
  foreach($key in $ordinary){
    $slot=$ctx.Slots[$key]
    Invoke-LinkChange $rows[$key]
    Assert-Links ((Get-FileImage $slot.Link) -ceq $before[$slot.Link] -and
      ![IO.File]::Exists($slot.Record)) "$key restored exact bytes and released the record"
    $expected[$key]='Replace'
    $rows=Get-LinkChoices $ctx $expected
  }
  Assert-LinkState $ctx $before
  'PASS all four desktop and Programs originals restored byte-for-byte, unrelated and Startup links preserved'

  $ctx=New-LinkCase 'foreign'
  Write-FixtureLink ($ctx.Slots['Desktop-ChatGPT'].Link) $otherClient 'Unverified executable'
  Write-FixtureLink ($ctx.Slots['Desktop-Codex'].Link) $client 'Custom arguments' '--extra'
  Write-FixtureLink ($ctx.Slots['Programs-ChatGPT'].Link) "$package\LeafVein.exe" $description
  Write-FixtureLink ($ctx.Slots['Programs-Codex'].Link) $client 'Eligible control'
  Write-FixtureLink ($ctx.Slots[$dedicated].Link) "$package\LeafVein.exe" $description
  $before=Get-LinkState $ctx
  [void](Get-LinkChoices $ctx @{'Programs-Codex'='Replace'})
  Assert-LinkState $ctx $before
  'PASS foreign targets, extra arguments and unowned same-name shortcuts hidden or blocked'

  $ctx=New-LinkCase 'conflicts'
  $slot=$ctx.Slots['Programs-ChatGPT']
  $expected=@{'Desktop-LeafVein'='Create'; 'Programs-ChatGPT'='Replace'}
  Write-FixtureLink $slot.Link $client 'Before confirmation'
  $rows=Get-LinkChoices $ctx $expected
  $prior=Get-FileImage $slot.Link
  Write-FixtureLink $slot.Link $client 'Changed after confirmation'
  Assert-Links ((Get-FileImage $slot.Link) -cne $prior) 'link conflict fixture must differ'
  Assert-ChangeRefused $ctx $rows[$slot.Key] 'changed but still eligible shortcut invalidates Replace'
  $rows=Get-LinkChoices $ctx $expected
  $lock=[IO.File]::Open($slot.Link,'Open','Read','Read')
  try{Assert-ChangeRefused $ctx $rows[$slot.Key] 'locked original prevents replacement and leaves no record'}
  finally{$lock.Dispose()}
  Install-FixtureSlot $ctx $slot $rows[$slot.Key]
  $expected[$slot.Key]='Restore'
  $rows=Get-LinkChoices $ctx $expected
  # JSON remains semantically identical. A pending confirmation must bind the exact record bytes.
  [IO.File]::AppendAllText($slot.Record,"`r`n")
  $fresh=Get-LinkChoices $ctx $expected
  Assert-ChangeRefused $ctx $rows[$slot.Key] 'record byte change invalidates Restore'
  $restore=$fresh[$slot.Key]
  $recordBytes=[IO.File]::ReadAllBytes($slot.Record)
  $managedBytes=[IO.File]::ReadAllBytes($slot.Link)
  $blocked=@{'Desktop-LeafVein'='Create'}
  $invalid=@{Digest=('0'*64); OriginalDigest=('0'*64); Path="$($ctx.Startup)\ChatGPT.lnk"; Launcher="$Proof\other package\Start.cmd"}
  foreach($name in $invalid.Keys){
    $saved=ConvertFrom-Json -InputObject ([Text.Encoding]::UTF8.GetString($recordBytes))
    $saved.$name=$invalid[$name]
    [IO.File]::WriteAllText($slot.Record,(ConvertTo-Json -InputObject $saved -Compress))
    [void](Get-LinkChoices $ctx $blocked)
    Assert-ChangeRefused $ctx $restore "invalid record $name must preserve both files"
  }
  [IO.File]::WriteAllText($slot.Record,'{')
  [void](Get-LinkChoices $ctx $blocked)
  Assert-ChangeRefused $ctx $restore 'malformed record must preserve the managed link and damaged record'
  [IO.File]::WriteAllBytes($slot.Record,$recordBytes)
  Write-FixtureLink $slot.Link $otherClient $description
  [void](Get-LinkChoices $ctx $blocked)
  Assert-ChangeRefused $ctx $restore 'third-party shortcut must survive a pending Restore'
  $saved=ConvertFrom-Json -InputObject ([Text.Encoding]::UTF8.GetString($recordBytes))
  $saved.Digest=Get-FixtureHash $slot.Link
  [IO.File]::WriteAllText($slot.Record,(ConvertTo-Json -InputObject $saved -Compress))
  [void](Get-LinkChoices $ctx $blocked)
  [IO.File]::WriteAllBytes($slot.Link,$managedBytes)
  [IO.File]::WriteAllBytes($slot.Record,$recordBytes)
  $rows=Get-LinkChoices $ctx $expected
  Invoke-LinkChange $rows[$slot.Key]
  Assert-Links ((Get-FileImage $slot.Link) -ceq $saved.Original -and ![IO.File]::Exists($slot.Record)) 'valid backup remains usable after conflicts'
  'PASS link and record rechecks, locked original, malformed records, digest and ownership protection'

  $ctx=New-LinkCase 'rebind'
  $slot=$ctx.Slots['Desktop-ChatGPT']
  $expected=@{'Desktop-LeafVein'='Create'; 'Desktop-ChatGPT'='Replace'}
  Write-FixtureLink $slot.Link $oldClient 'Retired direct original'
  $original=Get-FileImage $slot.Link
  $rows=Get-LinkChoices $ctx $expected $oldClient
  Install-FixtureSlot $ctx $slot $rows[$slot.Key] $oldClient
  $expected[$slot.Key]='Restore'
  $rows=Get-LinkChoices $ctx $expected $oldClient
  $staleRestore=$rows[$slot.Key]
  $recordBytes=[IO.File]::ReadAllBytes($slot.Record)
  $recordImage=Get-FileImage $slot.Record
  $badTarget="$($ctx.Data)\different target.lnk"
  $badArguments="$($ctx.Data)\extra arguments.lnk"
  Write-FixtureLink $badTarget $otherClient 'Uncorroborated direct target'
  Write-FixtureLink $badArguments $oldClient 'Old target with arguments' '--extra'
  [IO.File]::Delete($oldClient)
  Assert-ChangeRefused $ctx $staleRestore 'retired executable cannot be restored through a stale selection'
  $expected[$slot.Key]='Rebind'
  $rows=Get-LinkChoices $ctx $expected
  $rebind=$rows[$slot.Key]
  Assert-Links ($fields.Target.GetValue($rebind) -ieq $client) 'Rebind must disclose the verified current client'
  Assert-ChangeRefused $ctx $rebind 'Rebind requires separate confirmation'
  Assert-ChangeRefused $ctx $rebind 'empty confirmation must be refused' ''
  Assert-ChangeRefused $ctx $rebind 'confirmation for another existing client must be refused' $otherClient
  Assert-ChangeRefused $ctx $rebind 'confirmation for the retired client must be refused' $oldClient
  # A matching backup digest alone cannot authorize arbitrary targets or arguments.
  foreach($bad in $badTarget,$badArguments){
    $saved=ConvertFrom-Json -InputObject ([Text.Encoding]::UTF8.GetString($recordBytes))
    $saved.Original=Get-FileImage $bad
    $saved.OriginalDigest=Get-FixtureHash $bad
    [IO.File]::WriteAllText($slot.Record,(ConvertTo-Json -InputObject $saved -Compress))
    [void](Get-LinkChoices $ctx $blocked)
    Assert-ChangeRefused $ctx $rebind 'changed original invalidates confirmed Rebind' $client
  }
  [IO.File]::WriteAllBytes($slot.Record,$recordBytes)
  $rows=Get-LinkChoices $ctx $expected
  $rebind=$rows[$slot.Key]
  $lock=[IO.File]::Open($slot.Record,'Open','Read','Read')
  try{Assert-ChangeRefused $ctx $rebind 'failed archival must retain managed entry and original record' $client}
  finally{$lock.Dispose()}
  $before=Get-LinkState $ctx
  Invoke-LinkChange $rebind $client
  $rebuilt=Read-FixtureLink $slot.Link
  Assert-Links ($rebuilt.Target -ieq $client -and !$rebuilt.Arguments -and
    $rebuilt.Work -ine [IO.Path]::GetDirectoryName($oldClient) -and
    $rebuilt.Icon -notmatch [regex]::Escape($oldClient) -and
    (Get-FileImage $slot.Link) -cne $original) 'confirmed Rebind publishes a fresh direct link to the current client'
  $archives=@([IO.Directory]::GetFiles($ctx.Store,"$($slot.Key).original-*.json"))
  Assert-Links ($archives.Count -eq 1 -and ![IO.File]::Exists($slot.Record) -and
    (Get-FileImage $archives[0]) -ceq $recordImage) 'complete original v1 record archived byte-for-byte outside the active slot'
  $archived=ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($archives[0]))
  Assert-Links ($archived.Original -ceq $original) 'archive retains the retired original shortcut bytes'
  $before.Remove($slot.Record)
  $before[$archives[0]]=$recordImage
  $before[$slot.Link]=Get-FileImage $slot.Link
  Assert-LinkState $ctx $before
  $expected[$slot.Key]='Replace'
  [void](Get-LinkChoices $ctx $expected)
  Assert-LinkState $ctx $before
  'PASS separately confirmed Rebind, invalid backup rejection, archival rollback and exact original preservation'
}finally{[void][Runtime.InteropServices.Marshal]::ReleaseComObject($shell)}
'PASS desktop shortcut choices and changes'
