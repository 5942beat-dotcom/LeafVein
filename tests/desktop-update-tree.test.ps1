#Requires -Version 7.0
using namespace System.IO
using namespace System.IO.Compression

# Inspect the portable assembly without invoking Main. All mutations stay in Proof.
param(
  [Parameter(Mandatory)][string]$Root,
  [Parameter(Mandatory)][string]$Proof
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest

function Assert-Tree([bool]$Condition,[string]$Label){
  if(!$Condition){throw "FAIL UpdateTree $Label"}
}
function Assert-Rejected([string]$Label,[scriptblock]$Action){
  try{$null=& $Action}
  catch{
    $cause=$_.Exception.GetBaseException()
    if(($cause -is [InvalidDataException] -or $cause -is [IOException] -or
        $cause -is [UnauthorizedAccessException] -or $cause -is [ArgumentException] -or
        $cause -is [InvalidOperationException] -or $cause -is [ComponentModel.Win32Exception]) -and
        ![string]::IsNullOrWhiteSpace($cause.Message)){return}
    throw [Exception]::new("FAIL UpdateTree $Label raised an unexpected $($cause.GetType().FullName) - $($cause.Message)",$_.Exception)
  }
  throw "FAIL UpdateTree $Label was accepted"
}

if(!$IsWindows){throw 'Run this test on Windows with PowerShell 7.'}
if(![Path]::IsPathFullyQualified($Proof)){throw 'Proof must be a new absolute directory.'}
$Root=[Path]::TrimEndingDirectorySeparator([Path]::GetFullPath($Root,$PWD.Path))
$Proof=[Path]::TrimEndingDirectorySeparator([Path]::GetFullPath($Proof))
foreach($path in $Root,$Proof){
  if($path -notmatch '\A[A-Za-z]:\\' -or [DriveInfo]::new([Path]::GetPathRoot($path)).DriveType -ne [DriveType]::Fixed){
    throw 'Root and Proof must be on local fixed drives.'
  }
  for($dir=[DirectoryInfo]::new($path);$null -ne $dir;$dir=$dir.Parent){
    if($dir.Exists -and ($dir.Attributes -band [FileAttributes]::ReparsePoint)){throw "Linked test path component $($dir.FullName)"}
  }
}
if((Test-Path -LiteralPath $Proof) -or $Proof.StartsWith($Root.TrimEnd('\')+'\',[StringComparison]::OrdinalIgnoreCase)){
  throw 'Proof must be a new directory outside the supplied package.'
}
$exe=[Path]::Combine($Root,'LeafVein.exe')
if(![File]::Exists($exe) -or ([File]::GetAttributes($exe) -band [FileAttributes]::ReparsePoint)){
  throw 'Root must contain a regular portable LeafVein.exe.'
}
$assembly=[Reflection.Assembly]::LoadFile($exe)
if($assembly.GetManifestResourceInfo('LeafVein.zip') -or !$assembly.GetManifestResourceInfo('LeafVein.index')){
  throw 'Expected the indexed portable launcher from the extracted ZIP.'
}
$tree=$assembly.GetType('LeafVein.UpdateTree',$true)
Assert-Tree ($tree.IsNotPublic -and $tree.IsAbstract -and $tree.IsSealed) 'expected an internal static class'
function Get-TreeMethod([string]$Name,[type]$Signature){
  $invoke=$Signature.GetMethod('Invoke')
  $flags=[Reflection.BindingFlags]'Static,NonPublic,Public,ExactBinding'
  $parameters=[type[]]($invoke.GetParameters().ParameterType)
  $method=$tree.GetMethod($Name,$flags,$null,$parameters,$null)
  if(!$method -or $method.ReturnType -ne $invoke.ReturnType){throw "Missing UpdateTree.$Name with signature $Signature"}
  $method.CreateDelegate($Signature)
}
$current=Get-TreeMethod Current ([Func[string,string]])
$fingerprint=Get-TreeMethod Fingerprint ([Func[string,bool,string]])
$expandedSize=Get-TreeMethod ExpandedSize ([Func[Stream,string,long]])
$extract=Get-TreeMethod Extract ([Func[Stream,string,string,string]])
$extractChecked=Get-TreeMethod ExtractChecked ([Func[Stream,string,string,string,string]])
function Get-TreeHash([string]$Folder,[bool]$Idle=$false){
  $hash=$fingerprint.Invoke($Folder,$Idle)
  Assert-Tree ($hash -cmatch '\A[0-9a-f]{64}\z') "Fingerprint must be lowercase SHA256 for $Folder"
  return $hash
}

$installed=$current.Invoke($Root)
Assert-Tree ($installed -ceq (Get-TreeHash $Root)) 'Current disagrees with the original portable tree fingerprint'
'PASS original portable index and complete tree fingerprint'

[void](New-Item -ItemType Directory -Path $Proof)
$package='LeafVein-0.5.1-Voice-win-x64'
$utf8=[Text.Encoding]::UTF8
$files=[ordered]@{
  'LeafVein.exe'=[byte[]]@(0x4d,0x5a,0x00,0xff,0x01)
  'Start.cmd'=$utf8.GetBytes('@rem synthetic fixture '+('x'*128))
  'engine/Desktop.ps1'=$utf8.GetBytes('# synthetic '+[char]0x53f6+[char]0x8109)
  'LeafVein.build.json'=$utf8.GetBytes('{"schema":1,"host":"codex","version":"0.5.1","edition":"voice","architecture":"x64"}')
}
function Add-TreeEntry([ZipArchive]$Archive,[string]$Name,[byte[]]$Bytes,[int]$Attributes=0){
  $entry=$Archive.CreateEntry($Name,[CompressionLevel]::Optimal)
  $entry.ExternalAttributes=$Attributes
  $output=$entry.Open()
  try{$output.Write($Bytes,0,$Bytes.Length)}finally{$output.Dispose()}
}
function New-TreeZip([string]$Id,[string]$Extra,[int]$Attributes=0,[string]$Prefix=$package,[string]$Omit){
  $path=[Path]::Combine($Proof,"$Id.zip")
  $archive=[ZipFile]::Open($path,[ZipArchiveMode]::Create)
  try{
    foreach($key in $files.Keys){
      if($key -cne $Omit){Add-TreeEntry $archive "$Prefix/$key" $files[$key]}
    }
    if($Extra){Add-TreeEntry $archive $Extra ($utf8.GetBytes('Start.cmd')) $Attributes}
  }finally{$archive.Dispose()}
  return $path
}
function Invoke-ZipCheck([string]$Archive,[string]$Dest,[string]$Reject){
  # Open outside the rejection assertion so a missing fixture cannot pass a negative test.
  $stream=[File]::OpenRead($Archive)
  try{
    if($Dest){
      $operation={ $extract.Invoke($stream,$package,$Dest) }
      $methodName='Extract'
    }else{
      $operation={ $expandedSize.Invoke($stream,$package) }
      $methodName='ExpandedSize'
    }
    if($Reject){Assert-Rejected "$methodName / $Reject" $operation}
    else{& $operation}
  }finally{$stream.Dispose()}
}

$valid=New-TreeZip valid
$expectedSize=0L
foreach($key in $files.Keys){$expectedSize+=$files[$key].Length}
$actualSize=Invoke-ZipCheck $valid
Assert-Tree ($actualSize -eq $expectedSize) "ExpandedSize expected $expectedSize bytes, received $actualSize"
$first=[Path]::Combine($Proof,'first')
$second=[Path]::Combine($Proof,'second tree')
foreach($dest in $first,$second){
  $reported=Invoke-ZipCheck $valid -Dest $dest
  Assert-Tree ([Directory]::Exists($dest)) 'Extract did not create the requested destination'
  Assert-Tree ([Directory]::GetFiles($dest,'*',[SearchOption]::AllDirectories).Length -eq $files.Count) 'unexpected extracted file count'
  foreach($key in $files.Keys){
    $path=[Path]::Combine($dest,$key)
    Assert-Tree ([File]::Exists($path)) "missing extracted member $key"
    Assert-Tree (([File]::ReadAllBytes($path) -join ',') -ceq ($files[$key] -join ',')) "extracted bytes differ for $key"
  }
  Assert-Tree ($reported -ceq (Get-TreeHash $dest $true)) 'Extract returned a different fingerprint from the extracted tree'
}
$baseline=Get-TreeHash $first
$mismatch=[Path]::Combine($Proof,'bad manifest')
$inputZip=[File]::OpenRead($valid)
try{
  Assert-Rejected 'valid ZIP with a different expected tree' {$extractChecked.Invoke($inputZip,$package,$mismatch,('0'*64))}
}finally{$inputZip.Dispose()}
Assert-Tree (!(Test-Path -LiteralPath $mismatch)) 'failed manifest check left an unregistered staging tree'
'PASS complete extraction with a mismatched manifest leaves no staged bytes'
Assert-Tree ((Get-TreeHash $second) -ceq $baseline) 'identical trees at different roots produced different fingerprints'
Assert-Rejected 'Current on a synthetic installation with a different EXE and index contents' {$current.Invoke($second)}
$desktop=[Path]::Combine($second,'engine','Desktop.ps1')
[File]::SetLastWriteTimeUtc($desktop,[File]::GetLastWriteTimeUtc($desktop).AddDays(-3))
Assert-Tree ((Get-TreeHash $second) -ceq $baseline) 'a timestamp change altered the fingerprint'
'PASS expanded byte count, extraction, portable identity and location-independent hashes'

# A shared reader permits ordinary hashing but prevents an exclusive idle check.
$handle=[File]::Open($desktop,[FileMode]::Open,[FileAccess]::Read,[FileShare]::Read)
try{
  Assert-Tree ((Get-TreeHash $second) -ceq $baseline) 'ordinary hashing failed with a shared reader'
  Assert-Rejected 'idle check with an open nested file' {$fingerprint.Invoke($second,$true)}
}finally{$handle.Dispose()}
$handle=[File]::Open($desktop,[FileMode]::Open,[FileAccess]::Read,[FileShare]::None)
try{Assert-Rejected 'exclusive file lock' {$fingerprint.Invoke($second,$true)}}finally{$handle.Dispose()}
Assert-Tree ((Get-TreeHash $second $true) -ceq $baseline) 'idle check did not recover after releasing the locks'

$fixtureExe=[Path]::Combine($second,'LeafVein.exe')
$modified=[byte[]]$files['LeafVein.exe'].Clone()
$modified[4]=2
[File]::WriteAllBytes($fixtureExe,$modified)
Assert-Tree ((Get-TreeHash $second) -cne $baseline) 'same-length EXE modification was ignored'
[File]::WriteAllBytes($fixtureExe,$files['LeafVein.exe'])
[File]::AppendAllText($desktop,' appended')
Assert-Tree ((Get-TreeHash $second) -cne $baseline) 'appended nested content was ignored'
[File]::WriteAllBytes($desktop,$files['engine/Desktop.ps1'])
$extra=[Path]::Combine($second,'engine','extra.bin')
$renamed=[Path]::Combine($second,'engine','other.bin')
[File]::WriteAllText($extra,'additional content')
$withExtra=Get-TreeHash $second
Assert-Tree ($withExtra -cne $baseline) 'an extra file was ignored'
[File]::Move($extra,$renamed)
Assert-Tree ((Get-TreeHash $second) -cne $withExtra) 'renaming a file without changing its bytes was ignored'
[File]::Delete($renamed)
Assert-Tree ((Get-TreeHash $second) -ceq $baseline) 'restoring the original files did not restore the fingerprint'
'PASS shared and exclusive locks, recovery, EXE bytes, nested content and file names'

# Both links and their targets are synthetic and confined to Proof.
$hard=[Path]::Combine($Proof,'second-name.bin')
[void](New-Item -ItemType HardLink -Path $hard -Target $desktop)
try{
  foreach($idle in $false,$true){Assert-Rejected "hard-linked file (requireIdle=$idle)" {$fingerprint.Invoke($second,$idle)}}
}finally{[File]::Delete($hard)}
$junction=[Path]::Combine($second,'linked')
[void](New-Item -ItemType Junction -Path $junction -Target ([Path]::Combine($first,'engine')))
try{
  foreach($idle in $false,$true){Assert-Rejected "directory junction (requireIdle=$idle)" {$fingerprint.Invoke($second,$idle)}}
}finally{[Directory]::Delete($junction)}
Assert-Tree ((Get-TreeHash $second $true) -ceq $baseline) 'removing the synthetic links did not restore the tree'
'PASS hard links and directory junctions rejected in both fingerprint modes'

$occupied=[Path]::Combine($Proof,'occupied')
[void][Directory]::CreateDirectory($occupied)
Invoke-ZipCheck $valid -Dest $occupied -Reject 'existing empty destination'
Assert-Tree ([Directory]::GetFileSystemEntries($occupied).Length -eq 0) 'existing empty destination was modified'
$sentinel=[Path]::Combine($occupied,'Start.cmd')
[File]::WriteAllText($sentinel,'keep existing bytes')
Invoke-ZipCheck $valid -Dest $occupied -Reject 'existing destination with a colliding file'
Assert-Tree ([File]::ReadAllText($sentinel) -ceq 'keep existing bytes' -and [Directory]::GetFileSystemEntries($occupied).Length -eq 1) 'destination conflict overwrote or added files'
'PASS existing destinations preserved'

$invalid=@(
  @{Id='traversal';Extra="$package/../escaped.bin"}
  @{Id='dot-segment';Extra="$package/engine/./alias.bin"}
  @{Id='empty-segment';Extra="$package/engine//alias.bin"}
  @{Id='device';Extra="$package/engine/cOn.txt"}
  @{Id='device-directory';Extra="$package/COM1/data.bin"}
  @{Id='trailing-dot';Extra="$package/engine/data."}
  @{Id='trailing-space';Extra="$package/engine /data.bin"}
  @{Id='backslash';Extra="$package/engine\extra.bin"}
  @{Id='ads';Extra="$package/Start.cmd:payload"}
  @{Id='unix-symlink';Extra="$package/link";Attributes=(0xa1ff -shl 16)}
  @{Id='windows-reparse';Extra="$package/link";Attributes=0x400}
  @{Id='two-roots';Extra='LeafVein-0.5.2-Voice-win-x64/extra.bin'}
  @{Id='duplicate';Extra="$package/Start.cmd"}
  @{Id='case-duplicate';Extra="$package/ENGINE/desktop.PS1"}
  @{Id='nested-root';Prefix="$package/$package"}
  @{Id='file-as-directory';Extra="$package/Start.cmd/child.bin"}
  @{Id='directory-as-file';Extra="$package/engine"}
  @{Id='missing-exe';Omit='LeafVein.exe'}
  @{Id='missing-start';Omit='Start.cmd'}
  @{Id='missing-desktop';Omit='engine/Desktop.ps1'}
  @{Id='missing-build';Omit='LeafVein.build.json'}
)
foreach($bad in $invalid){
  $archive=New-TreeZip @bad
  $dest=[Path]::Combine($Proof,'out-'+$bad.Id)
  Invoke-ZipCheck $archive -Reject $bad.Id
  Invoke-ZipCheck $archive -Dest $dest -Reject $bad.Id
  Assert-Tree (!(Test-Path -LiteralPath ([Path]::Combine($Proof,'escaped.bin')))) "path traversal escaped the destination for $($bad.Id)"
  Assert-Tree (!(Test-Path -LiteralPath $dest)) "rejected archive left a destination for $($bad.Id)"
}
"PASS $($invalid.Count) invalid ZIP cases rejected by ExpandedSize and Extract"
'PASS desktop update tree'
