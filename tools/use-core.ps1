#Requires -Version 7.2
# Use only the locked Git commit or its exported source bundle. Never use a live peer.
[CmdletBinding()]
param([string]$Repo,[string]$Archive,[switch]$ProjectSources)
$ErrorActionPreference='Stop'
$project=Split-Path -Parent $PSScriptRoot
$tool=Join-Path $PSScriptRoot 'core_sync.py'
if($Repo -and $Archive){throw 'Provide only one core source.'}
if($Repo -or $Archive){
  $source=if($Repo){@('--repo',$Repo)}else{@('--archive',$Archive)}
  & python -B $tool sync --project $project @source |Out-Host
  if($LASTEXITCODE){throw 'Cannot import the pinned core revision.'}
}
& python -B $tool verify --project $project |Out-Host
if($LASTEXITCODE){throw 'Missing or incompatible core. Run tools/use-core.ps1 with -Repo or -Archive.'}
$parts=Get-Content -Raw -LiteralPath "$PSScriptRoot\core-parts.json"|ConvertFrom-Json -AsHashtable
$map=[ordered]@{}
foreach($item in $parts.GetEnumerator()){
  $output=[IO.MemoryStream]::new()
  try{
    foreach($relative in $item.Value){
      $source=Join-Path $project $relative
      $file=Get-Item -LiteralPath $source -Force
      if(($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $file.PSIsContainer){throw "Invalid input: $source"}
      if($output.Length){$output.WriteByte(10)}
      $data=[IO.File]::ReadAllBytes($source)
      $output.Write($data,0,$data.Length)
    }
    $map[$item.Key]=$output.ToArray()
  }finally{$output.Dispose()}
}
if($ProjectSources){
  # Source-mode Node and existing fixture paths use generated copies. The product
  # build reads verified files directly, never these convenience projections.
  $stamp=Join-Path $project '.leaf-generated.json'
  $old=if(Test-Path -LiteralPath $stamp){Get-Content -Raw -LiteralPath $stamp|ConvertFrom-Json -AsHashtable}else{@{}}
  $new=[ordered]@{}
  foreach($item in $map.GetEnumerator()){
    $target=Join-Path $project $item.Key
    $new[$item.Key]=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($item.Value))
    if(Test-Path -LiteralPath $target){
      $file=Get-Item -LiteralPath $target -Force
      if(($file.Attributes -band [IO.FileAttributes]::ReparsePoint) -or $file.PSIsContainer){throw "Not a generated file: $target"}
      $current=(Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash
      if($current -ceq $new[$item.Key]){continue}
      if($current -cne $old[$item.Key]){throw "Review local changes before regenerating $target"}
    }
    $parent=Get-Item -LiteralPath (Split-Path -Parent $target)
    if($parent.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Linked projection folder'}
    $tmp=$target+'.'+[guid]::NewGuid().ToString('N')+'.tmp'
    [IO.File]::WriteAllBytes($tmp,$item.Value)
    try{[IO.File]::Move($tmp,$target,$true)}finally{if([IO.File]::Exists($tmp)){[IO.File]::Delete($tmp)}}
  }
  [IO.File]::WriteAllText($stamp,($new|ConvertTo-Json -Compress))
}
return $map
