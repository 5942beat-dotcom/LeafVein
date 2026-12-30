#Requires -Version 5.1
# Windows PowerShell 5.1 x64 STA. Load the packaged assembly without invoking Main.
# Keep all synthetic links, records and conflict evidence under a fresh Proof directory.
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

function Assert-Migration([bool]$Condition,[string]$Message){
  if(!$Condition){throw "FAIL desktop migration: $Message"}
}
function Resolve-LocalPath([string]$Path){
  if($Path -notmatch '\A[A-Za-z]:[\\/][^:]*\z'){throw 'An absolute local path is required.'}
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
$cmd=Resolve-LocalPath "$base\Start.cmd"
Assert-Migration ([IO.File]::Exists($exe) -and [IO.File]::Exists($cmd)) 'missing package launcher'
$assembly=[Reflection.Assembly]::LoadFile($exe)
$api=$assembly.GetType('LeafVein.DesktopShortcut',$true)
$static=[Reflection.BindingFlags]'NonPublic,Static'
$instance=[Reflection.BindingFlags]'NonPublic,Instance'
$discover=$api.GetMethod('Discover',$static,$null,[type[]]@([string],[string],[string],[string],[string]),$null)
Assert-Migration ($discover -and $discover.ReturnType.Name -ceq 'Candidate[]') 'Discover contract'
$candidateType=$discover.ReturnType.GetElementType()
$migrate=$api.GetMethod('Migrate',$static,$null,[type[]]@($discover.ReturnType,[string],[Action[int]]),$null)
Assert-Migration ($migrate -and $migrate.ReturnType -eq [void]) 'Migrate contract'
$fields=@{}
foreach($name in 'Key','Link','Previous','Version','Destination'){
  $field=$candidateType.GetField($name,$instance)
  Assert-Migration ($field -and $field.IsAssembly -and $field.FieldType -eq [string]) "Candidate.$name contract"
  $fields[$name]=$field
}

$null=New-Item -ItemType Directory -Path $Proof -ErrorAction Stop
$previous="$Proof\旧包 A"
$package="$Proof\新包 B"
$oldClient="$Proof\old icon\app\ChatGPT.exe"
$client="$Proof\new icon\app\ChatGPT.exe"
foreach($dir in $previous,$package){
  [void][IO.Directory]::CreateDirectory($dir)
  [IO.File]::Copy($exe,"$dir\LeafVein.exe")
  [IO.File]::Copy($cmd,"$dir\Start.cmd")
}
foreach($icon in $oldClient,$client){
  [void][IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($icon))
  [IO.File]::WriteAllText($icon,'Inert synthetic icon source only')
}
$versionInfo=[Diagnostics.FileVersionInfo]::GetVersionInfo("$previous\LeafVein.exe")
Assert-Migration ($versionInfo.ProductVersion -and $versionInfo.ProductVersion -ne '0.0.0.0') 'versioned LeafVein.exe required'
$description='LeafVein · 叶脉主题'
$allowed='Desktop-ChatGPT','Desktop-Codex','Programs-ChatGPT','Programs-Codex','Desktop-LeafVein'

function New-MigrationCase([string]$Name){
  $dir="$Proof\$Name"
  $ctx=@{
    Desktop="$dir\Desktop"; Programs="$dir\Programs"; Startup="$dir\Programs\Startup"
    Data="$dir\LeafVein"; Store="$dir\LeafVein\shortcuts-v1"; Slots=@{}
  }
  foreach($folder in $ctx.Desktop,$ctx.Startup,$ctx.Store){[void][IO.Directory]::CreateDirectory($folder)}
  foreach($key in $allowed){
    $area,$title=$key.Split('-')
    if($key -ceq 'Desktop-LeafVein'){$title='ChatGPT · 叶脉'}
    $ctx.Slots[$key]=@{
      Key=$key; Link="$($ctx[$area])\$title.lnk"; Record="$($ctx.Store)\$key.json"
      Original=''; OriginalDigest=''
    }
  }
  return $ctx
}
function Get-FixtureHash([string]$Path){
  (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash
}
function Write-FixtureLink([string]$Path,[string]$Target,[string]$Work,[string]$Arguments='',
                           [string]$Label=$description){
  $link=$shell.CreateShortcut($Path)
  try{
    $link.TargetPath=$Target
    $link.Arguments=$Arguments
    $link.WorkingDirectory=$Work
    $link.WindowStyle=1
    $link.IconLocation="$oldClient,0"
    $link.Description=$Label
    $link.Save()
  }finally{[void][Runtime.InteropServices.Marshal]::ReleaseComObject($link)}
}
function Read-FixtureRecord($Slot){
  ConvertFrom-Json -InputObject ([IO.File]::ReadAllText($Slot.Record))
}
function Write-FixtureRecord($Slot,$Record){
  [IO.File]::WriteAllText($Slot.Record,(ConvertTo-Json -InputObject $Record -Compress))
}
function Set-ManagedSlot($Slot,[string]$Owner=$previous,[string]$Target="$Owner\LeafVein.exe",[string]$Arguments=''){
  if($Slot.Key -cne 'Desktop-LeafVein'){
    Write-FixtureLink $Slot.Link $oldClient ([IO.Path]::GetDirectoryName($oldClient)) '' $Slot.Key
    $Slot.Original=[Convert]::ToBase64String([IO.File]::ReadAllBytes($Slot.Link))
    $Slot.OriginalDigest=Get-FixtureHash $Slot.Link
  }
  Write-FixtureLink $Slot.Link $Target $Owner $Arguments
  Write-FixtureRecord $Slot ([ordered]@{
    Version=1; Path=$Slot.Link; Launcher="$Owner\Start.cmd"; Digest=(Get-FixtureHash $Slot.Link)
    Original=$Slot.Original; OriginalDigest=$Slot.OriginalDigest
  })
}
function Get-FixtureState($Context){
  $state=@{}
  foreach($folder in $Context.Desktop,$Context.Programs,$Context.Startup,$Context.Store){
    foreach($path in [IO.Directory]::GetFiles($folder)){$state[$path]=Get-FixtureHash $path}
  }
  return $state
}
# A committed or subsequently rolled back v1 slot must keep its exact original
# record and link. Count only proven archives, so stray holds still fail.
function Assert-MigrationArchive($Context,$Slot,$Expected){
  $matchesFound=@([IO.Directory]::GetFiles($Context.Store,"$($Slot.Key).migration-*.json"))
  Assert-Migration ($matchesFound.Count -eq 1) 'one durable backup per changed slot'
  $json=$matchesFound[0]
  $prefix=$json.Substring(0,$json.Length-5)
  Assert-Migration ($prefix -cmatch '\.migration-[a-f0-9]{32}$') 'archive identity'
  $paths=@{$json=$Expected[$Slot.Record]; "$prefix.lnk.bak"=$Expected[$Slot.Link]}
  if($Slot.OriginalDigest){$paths["$prefix.original.bak"]=$Slot.OriginalDigest}
  foreach($path in $paths.Keys){
    Assert-Migration ((Get-FixtureHash $path) -ceq $paths[$path]) "archived original $path"
    $Expected[$path]=$paths[$path]
  }
}
function Assert-FixtureState($Context,$Expected,[string[]]$Changed=@()){
  $actual=Get-FixtureState $Context
  Assert-Migration ($actual.Count -eq $Expected.Count) 'unexpected file count or staging residue'
  foreach($path in $Expected.Keys){
    Assert-Migration ($actual.ContainsKey($path) -and ($Changed -icontains $path -or
      $actual[$path] -ceq $Expected[$path])) "missing or unexpectedly changed file $path"
  }
}
function Find-MigrationCandidates($Context,[string[]]$Expected){
  $before=Get-FixtureState $Context
  $parameters=[object[]]@($package.PSObject.BaseObject,$Context.Data.PSObject.BaseObject,
    $Context.Desktop.PSObject.BaseObject,$Context.Programs.PSObject.BaseObject,$Context.Startup.PSObject.BaseObject)
  $rows=$discover.Invoke($null,$parameters)
  Assert-Migration ($null -ne $rows) 'Discover returned null'
  Assert-FixtureState $Context $before
  $found=@{}
  foreach($row in $rows){
    $key=$fields.Key.GetValue($row)
    Assert-Migration ($Expected -ccontains $key -and !$found.ContainsKey($key)) "unexpected or duplicate candidate $key"
    Assert-Migration ($fields.Link.GetValue($row) -ieq $Context.Slots[$key].Link) "$key fixed link path"
    $source=$fields.Previous.GetValue($row)
    $destination=$fields.Destination.GetValue($row)
    Assert-Migration ($source -iin @($previous,"$previous\LeafVein.exe","$previous\Start.cmd") -and
      $destination -iin @($package,"$package\LeafVein.exe","$package\Start.cmd")) "$key source and destination packages"
    $version=$fields.Version.GetValue($row)
    Assert-Migration ($version -and ($version -replace '^v','') -cin @($versionInfo.ProductVersion,$versionInfo.FileVersion)) "$key source version"
    $found[$key]=$row
  }
  Assert-Migration ($found.Count -eq $Expected.Count) "expected [$($Expected -join ',')], discovered [$($found.Keys -join ',')]"
  return $found
}
function Invoke-Migration($Found,[string[]]$Selection,[Action[int]]$BeforeCommit){
  # Preserve the exact runtime Candidate[] type even for a single checked item.
  $selected=[Array]::CreateInstance($candidateType,$Selection.Length)
  for($i=0;$i -lt $Selection.Length;$i++){
    $selected.SetValue($Found[$Selection[$i]].PSObject.BaseObject,$i)
  }
  $parameters=[object[]]::new(3)
  $parameters[0]=$selected.PSObject.BaseObject
  $parameters[1]=$client.PSObject.BaseObject
  $parameters[2]=$BeforeCommit.PSObject.BaseObject
  $migrate.Invoke($null,$parameters)
}
function Assert-MigratedSlot($Slot){
  $key=$Slot.Key
  $saved=Read-FixtureRecord $Slot
  Assert-Migration ($saved.Version -eq 1 -and $saved.Path -ieq $Slot.Link -and
    $saved.Launcher -ieq "$package\Start.cmd" -and $saved.Digest -ceq (Get-FixtureHash $Slot.Link)) "$key migrated v1 ownership and digest"
  Assert-Migration ($saved.Original -ceq $Slot.Original -and $saved.OriginalDigest -ceq $Slot.OriginalDigest) "$key original backup preserved exactly"
  $link=$shell.CreateShortcut($Slot.Link)
  try{
    Assert-Migration ($link.TargetPath -ieq "$package\LeafVein.exe" -and !$link.Arguments -and
      $link.WorkingDirectory -ieq $package -and $link.WindowStyle -eq 1 -and $link.Description -ceq $description -and
      $link.IconLocation -match ('\A'+[regex]::Escape($client)+',\s*0\z')) "$key migrated target, arguments, working directory and icon"
  }finally{[void][Runtime.InteropServices.Marshal]::ReleaseComObject($link)}
}
function Test-SingleSelection($Context,[string[]]$Expected,[string]$Pick){
  $found=Find-MigrationCandidates $Context $Expected
  $before=Get-FixtureState $Context
  $calls=[Collections.Generic.List[int]]::new()
  Invoke-Migration $found @($Pick) ([Action[int]]{param($index) $calls.Add($index)})
  Assert-Migration (($calls -join ',') -ceq '0') 'only one selected commit'
  $slot=$Context.Slots[$Pick]
  Assert-MigratedSlot $slot
  Assert-MigrationArchive $Context $slot $before
  Assert-FixtureState $Context $before @($slot.Link,$slot.Record)
  $remaining=@($Expected | Where-Object {$_ -cne $Pick})
  [void](Find-MigrationCandidates $Context $remaining)
}

$shell=New-Object -ComObject WScript.Shell
try{
  $ctx=New-MigrationCase 'selection'
  foreach($key in $allowed){Set-ManagedSlot ($ctx.Slots[$key])}
  Test-SingleSelection $ctx $allowed 'Programs-Codex'
  'PASS all five v1 slots, read-only discovery, one checked replacement and exact backup preservation'

  $ctx=New-MigrationCase 'invalid'
  # The first two records deliberately have correct digests for foreign link contents.
  Set-ManagedSlot ($ctx.Slots['Desktop-ChatGPT']) -Target $oldClient
  Set-ManagedSlot ($ctx.Slots['Desktop-Codex']) -Arguments '--unexpected'
  $slot=$ctx.Slots['Programs-ChatGPT']
  Set-ManagedSlot $slot
  $record=Read-FixtureRecord $slot
  $record.Digest='0'*64
  Write-FixtureRecord $slot $record
  $slot=$ctx.Slots['Programs-Codex']
  Set-ManagedSlot $slot
  $record=Read-FixtureRecord $slot
  $record.OriginalDigest='0'*64
  Write-FixtureRecord $slot $record
  Set-ManagedSlot ($ctx.Slots['Desktop-LeafVein'])
  Test-SingleSelection $ctx @('Desktop-LeafVein') 'Desktop-LeafVein'
  'PASS foreign targets, extra arguments and bad link or backup digests skipped; dedicated entry retains empty backup'

  $ctx=New-MigrationCase 'ownership'
  Write-FixtureLink ($ctx.Slots['Desktop-ChatGPT'].Link) $oldClient ([IO.Path]::GetDirectoryName($oldClient)) '' 'ChatGPT'
  Write-FixtureLink ($ctx.Slots['Desktop-LeafVein'].Link) "$previous\LeafVein.exe" $previous
  Set-ManagedSlot ($ctx.Slots['Programs-Codex']) -Owner $package
  $slot=$ctx.Slots['Programs-ChatGPT']
  Set-ManagedSlot $slot
  # Both paths contain identical link bytes. The record cannot redirect the fixed slot into Startup.
  $record=Read-FixtureRecord $slot
  $record.Path="$($ctx.Startup)\ChatGPT.lnk"
  [IO.File]::Copy($slot.Link,$record.Path)
  Write-FixtureRecord $slot $record
  $extra=@{Key='Programs-Other'; Link="$($ctx.Programs)\Other.lnk"; Record="$($ctx.Store)\Programs-Other.json"}
  Set-ManagedSlot $extra
  Set-ManagedSlot ($ctx.Slots['Desktop-Codex'])
  Test-SingleSelection $ctx @('Desktop-Codex') 'Desktop-Codex'
  'PASS ordinary and unowned links, current package, conflicting record path, Startup and unsupported slot untouched'

  foreach($kind in 'Record','Link'){
    $ctx=New-MigrationCase "race-$kind"
    $selection='Desktop-ChatGPT','Programs-Codex'
    $first=$ctx.Slots[$selection[0]]
    $second=$ctx.Slots[$selection[1]]
    Set-ManagedSlot $first
    Set-ManagedSlot $second
    $found=Find-MigrationCandidates $ctx $selection
    $before=Get-FixtureState $ctx
    $victim=$second[$kind]
    if($kind -ceq 'Record'){
      # A byte-level change invalidates confirmation even when the v1 JSON still parses identically.
      $writer="$Proof\third-party.json"
      [IO.File]::WriteAllText($writer,([IO.File]::ReadAllText($victim)+"`r`n"))
    }else{
      $writer="$Proof\third-party.lnk"
      Write-FixtureLink $writer $oldClient ([IO.Path]::GetDirectoryName($oldClient)) '--custom' 'Third-party shortcut'
    }
    $writerHash=Get-FixtureHash $writer
    Assert-Migration ($writerHash -cne $before[$victim]) "$kind conflict fixture must differ"
    $trace=@{Calls=[Collections.Generic.List[int]]::new(); Written=$false}
    $hook=[Action[int]]{
      param([int]$index)
      $trace.Calls.Add($index)
      if($index -eq 1){
        # Observe a real first commit before inducing the failure that must undo it.
        Assert-MigratedSlot $first
        Assert-Migration ((Get-FixtureHash $victim) -ceq $before[$victim]) "$kind second item changed before hook"
        [IO.File]::Copy($writer,$victim,$true)
        $trace.Written=$true
      }
    }
    $refused=$false
    try{Invoke-Migration $found $selection $hook}
    catch{
      $cause=$_.Exception.GetBaseException()
      if(!$trace.Written -or ($cause -isnot [IO.IOException] -and $cause -isnot [IO.InvalidDataException] -and
         $cause -isnot [InvalidOperationException])){throw}
      $refused=$true
    }
    Assert-Migration ($refused -and $trace.Written -and ($trace.Calls -join ',') -ceq '0,1') "$kind conflict must abort the second commit"
    Assert-Migration ((Get-FixtureHash $first.Link) -ceq $before[$first.Link] -and
      (Get-FixtureHash $first.Record) -ceq $before[$first.Record]) "$kind failure must roll back both first-item files"
    Assert-Migration ((Get-FixtureHash $victim) -ceq $writerHash) "$kind third-party write must survive"
    Assert-MigrationArchive $ctx $first $before
    $before[$victim]=$writerHash
    Assert-FixtureState $ctx $before
    "PASS second-item $kind conflict, first-item rollback and third-party bytes preserved"
  }
}finally{[void][Runtime.InteropServices.Marshal]::ReleaseComObject($shell)}
'PASS desktop shortcut migration'
