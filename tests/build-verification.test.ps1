#Requires -Version 7.2
# Run only in a fresh area. A failed test keeps its own evidence.
param([Parameter(Mandatory)][string]$NodeExe,[Parameter(Mandatory)][string]$Proof)
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot
. "$root\tools\verify-build.ps1"
$Proof=[IO.Path]::GetFullPath($Proof,$PWD.Path)
Assert-LeafVerificationDirectory $Proof
$null=New-Item -Path $Proof -ItemType Directory -ErrorAction Stop
function Assert-Rejected([scriptblock]$Check,[string]$Pattern){
  try{& $Check}
  catch{
    if($_.Exception.Message -notmatch $Pattern){throw}
    "PASS rejection $Pattern"
    return
  }
  throw "Expected rejection: $Pattern"
}

$held=Join-Path $Proof 'retained'
& "$root\tools\build.ps1" -NodeExe $NodeExe -Output $held -VerifyOnly -Keep -OneClick
if(@(Get-ChildItem -LiteralPath $held -Force).Count -ne 1){throw 'Expected one private directory'}
$folder=(Get-ChildItem -LiteralPath $held -Directory -Force).FullName
$report=Join-Path $folder 'verification.json'
$metadata=Get-Content -Raw -LiteralPath $report|ConvertFrom-Json -AsHashtable
$name=$metadata.name
$entries=@($metadata.sha256.Keys|Where-Object {$_.StartsWith("$name/")}|ForEach-Object {$_.Substring($name.Length+1)})
$run=[pscustomobject]@{Base=$held;Folder=$folder;Id=[IO.File]::ReadAllText("$folder\.check-owner");Start=$metadata.started}
if(!$metadata.kept -or $entries.Count -ne $metadata.zipEntries -or !(Test-Path -LiteralPath "$folder\$name.exe")){throw 'Keep did not retain the package'}
[IO.File]::Move($report,"$Proof\retained.json")
'PASS explicit keep'
$arguments=@{Run=$run;Name=$name;Manifest=$entries;Checksums=[IO.File]::ReadAllLines("$folder\SHA256SUMS");OneClick=$true}

$sibling=Join-Path $Proof 'untouched.txt'
[IO.File]::WriteAllText($sibling,'sibling')
$extra=Join-Path $folder 'extra.txt'
[IO.File]::WriteAllText($extra,'unexpected')
Assert-Rejected {Complete-LeafVerification @arguments} 'Unexpected verification file'
if([IO.File]::ReadAllText($extra) -cne 'unexpected'){throw 'Extra file changed'}
[IO.File]::Move($extra,"$Proof\extra.txt")
$owner=Join-Path $folder '.check-owner'
[IO.File]::WriteAllText($owner,'different')
Assert-Rejected {Complete-LeafVerification @arguments} 'owner mismatch'
[IO.File]::WriteAllText($owner,$run.Id)
# A linked test entry must not affect its target.
$link=Join-Path $folder 'link'
$null=New-Item -ItemType Junction -Path $link -Target $Proof
try{Assert-Rejected {Complete-LeafVerification @arguments} 'Linked or outside'}
finally{
  if((Get-Item -LiteralPath $link -Force).LinkType -eq 'Junction'){[IO.Directory]::Delete($link,$false)}
}
$checksum=Join-Path $folder 'SHA256SUMS'
$original=[IO.File]::ReadAllBytes($checksum)
[IO.File]::AppendAllText($checksum,'changed')
Assert-Rejected {Complete-LeafVerification @arguments} 'Changed verification metadata'
[IO.File]::WriteAllBytes($checksum,$original)
foreach($e in $metadata.sha256.GetEnumerator()){
  if((Get-FileHash -LiteralPath (Join-Path $folder $e.Key)).Hash -ine $e.Value){throw "Evidence missing: $($e.Key)"}
}
'PASS failed checks preserved all inputs'
Complete-LeafVerification @arguments
if(@(Get-ChildItem -LiteralPath $folder -Force).Count -ne 1 -or !(Test-Path -LiteralPath $report)){throw 'Unexpected leftovers'}
if([IO.File]::ReadAllText($sibling) -cne 'sibling'){throw 'Sibling changed'}
'PASS verified artifacts removed, receipt and sibling retained'

# The release path still has to produce the regular files and reject overwrites.
$ordinary=New-LeafVerification (Join-Path $Proof 'release')
$normal=@{NodeExe=$NodeExe;Output=$ordinary.Folder;Version='0.5.0'}
& "$root\tools\build.ps1" @normal
Assert-Rejected {& "$root\tools\build.ps1" @normal} 'target already exists'
$title='LeafVein-0.5.0-win-x64'
$portable=Join-Path $ordinary.Folder $title
$archive=[IO.Compression.ZipFile]::OpenRead("$portable.zip")
try{$members=@($archive.Entries|ForEach-Object {$_.FullName.Substring($title.Length+1)})}
finally{$archive.Dispose()}
$runtime=Join-Path $portable 'runtime\node.exe'
$last=[IO.File]::Open($runtime,'Open','ReadWrite','None')
try{
  $last.Position=$last.Length-1
  $tail=$last.ReadByte()
  $last.Position=$last.Length-1
  $last.WriteByte($tail -bxor 1)
}finally{$last.Dispose()}
try{
  & "$env:windir\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -File "$PSScriptRoot\portable.test.ps1" -Directory $portable -Reject
  if($LASTEXITCODE){throw 'Damaged portable package was not rejected'}
}finally{
  $last=[IO.File]::Open($runtime,'Open','ReadWrite','None')
  try{$last.Position=$last.Length-1;$last.WriteByte($tail)}finally{$last.Dispose()}
}
Complete-LeafVerification -Run $ordinary -Name $title -Manifest $members -Checksums ([IO.File]::ReadAllLines("$($ordinary.Folder)\SHA256SUMS"))
'PASS regular build, overwrite refusal, tamper check and verified cleanup'
